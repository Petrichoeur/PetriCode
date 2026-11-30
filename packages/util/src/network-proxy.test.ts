import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { NetworkProxy } from "./network-proxy.js"

describe("NetworkProxy", () => {
  beforeEach(() => {
    NetworkProxy.configure(undefined)
    NetworkProxy.clearCaches()
  })

  afterEach(() => {
    NetworkProxy.configure(undefined)
    NetworkProxy.clearCaches()
  })

  test("bypasses loopback addresses automatically", () => {
    expect(NetworkProxy.resolveProxy("http://127.0.0.1:8000/v1", { proxy: "http://proxy.corp:8080" }, {})).toBeUndefined()
    expect(NetworkProxy.resolveProxy("http://localhost:11434/v1", { proxy: "http://proxy.corp:8080" }, {})).toBeUndefined()
    expect(NetworkProxy.resolveProxy("http://[::1]:49474/", { proxy: "http://proxy.corp:8080" }, {})).toBeUndefined()
    expect(NetworkProxy.resolveProxy("http://127.0.5.10:8080/", { proxy: "http://proxy.corp:8080" }, {})).toBeUndefined()
  })

  test("matches NO_PROXY domains, suffixes, wildcards, ports, and IPv4 CIDR ranges", () => {
    const entries = [".corp.internal", "10.0.0.0/8", "192.168.10.0/24", "vllm.lan:8000", "exact.host"]
    expect(NetworkProxy.bypassesProxy(new URL("https://api.corp.internal/v1"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("https://corp.internal/v1"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("http://10.42.1.9:8000/v1"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("http://192.168.10.55/health"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("http://192.168.11.55/health"), entries)).toBe(false)
    expect(NetworkProxy.bypassesProxy(new URL("http://vllm.lan:8000/v1"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("http://vllm.lan:9000/v1"), entries)).toBe(false)
    expect(NetworkProxy.bypassesProxy(new URL("https://exact.host/models"), entries)).toBe(true)
    expect(NetworkProxy.bypassesProxy(new URL("https://public.example.com/"), entries)).toBe(false)
  })

  test("resolves proxy precedence across config and environment variables", () => {
    const env = {
      HTTP_PROXY: "http://env-http:3128",
      HTTPS_PROXY: "http://env-https:3129",
      PETRICODE_HTTPS_PROXY: "http://petri-https:8443",
      NO_PROXY: ".env.local",
    }

    expect(NetworkProxy.resolveProxy("https://external.example.com", undefined, env)).toBe("http://petri-https:8443")
    expect(NetworkProxy.resolveProxy("http://external.example.com", undefined, env)).toBe("http://env-http:3128")

    expect(
      NetworkProxy.resolveProxy(
        "https://external.example.com",
        { proxy: "http://cfg-proxy:8080", httpsProxy: "http://cfg-https:8443" },
        env,
      ),
    ).toBe("http://cfg-https:8443")

    // `proxy: false` forces direct connections even when environment variables define a proxy.
    expect(NetworkProxy.resolveProxy("https://external.example.com", { proxy: false }, env)).toBeUndefined()

    // Env NO_PROXY and config noProxy merge instead of overwriting each other.
    expect(
      NetworkProxy.resolveProxy("https://svc.env.local", { proxy: "http://cfg-proxy:8080", noProxy: ".corp.lan" }, env),
    ).toBeUndefined()
    expect(
      NetworkProxy.resolveProxy("https://vllm.corp.lan", { proxy: "http://cfg-proxy:8080", noProxy: ".corp.lan" }, env),
    ).toBeUndefined()
  })

  test("loads additive PEM CA certificates from disk and inline PEM", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "petricode-ca-test-"))
    const caFile = path.join(dir, "corp-ca.pem")
    const fakePem = "-----BEGIN CERTIFICATE-----\nMIIBFAKECERTDATA\n-----END CERTIFICATE-----"
    fs.writeFileSync(caFile, fakePem, "utf8")

    try {
      const certs = NetworkProxy.loadCaCertificates({ caCert: `{file:${caFile}}` }, {})
      expect(certs).toBeDefined()
      expect(certs!.length).toBeGreaterThan(1)
      expect(certs!.at(-1)).toBe(fakePem)

      expect(NetworkProxy.loadCaCertificates(undefined, { NODE_EXTRA_CA_CERTS: caFile })?.at(-1)).toBe(fakePem)
      expect(NetworkProxy.loadCaCertificates(undefined, { PETRICODE_CA_CERT: caFile })?.at(-1)).toBe(fakePem)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test("resolves offline mode and tlsRejectUnauthorized from config or env", () => {
    expect(NetworkProxy.isOffline(undefined, {})).toBe(false)
    expect(NetworkProxy.isOffline(undefined, { PETRICODE_OFFLINE: "1" })).toBe(true)
    expect(NetworkProxy.isOffline({ offline: false }, { PETRICODE_OFFLINE: "1" })).toBe(false)

    expect(NetworkProxy.resolveRejectUnauthorized(undefined, {})).toBe(true)
    expect(NetworkProxy.resolveRejectUnauthorized(undefined, { PETRICODE_TLS_INSECURE: "1" })).toBe(false)
    expect(NetworkProxy.resolveRejectUnauthorized({ tlsRejectUnauthorized: true }, { PETRICODE_TLS_INSECURE: "1" })).toBe(
      true,
    )
  })

  test("makeFetch routes matching requests via configured proxy and bypasses noProxy", async () => {
    const seen: { url: string; proxy?: unknown }[] = []
    const stubFetch = (async (input: Request | string | URL, init?: RequestInit & { proxy?: unknown }) => {
      seen.push({ url: String(input), proxy: init?.proxy })
      return new Response("ok")
    }) as typeof globalThis.fetch

    NetworkProxy.configure({
      proxy: "http://proxy.corp.internal:8080",
      noProxy: ["10.0.0.0/8", ".corp.internal"],
    })
    const proxiedFetch = NetworkProxy.makeFetch(stubFetch)

    await proxiedFetch("https://registry.example.org/models")
    await proxiedFetch("https://vllm.corp.internal:8000/v1/models")
    await proxiedFetch("http://10.20.30.40:8000/v1/models")
    await proxiedFetch("http://127.0.0.1:49474/api/health")

    expect(seen).toEqual([
      { url: "https://registry.example.org/models", proxy: "http://proxy.corp.internal:8080" },
      { url: "https://vllm.corp.internal:8000/v1/models", proxy: undefined },
      { url: "http://10.20.30.40:8000/v1/models", proxy: undefined },
      { url: "http://127.0.0.1:49474/api/health", proxy: undefined },
    ])
  })

  test("blocks SSRF to cloud metadata, link-local, mapped IPv6, and external-to-private redirects", () => {
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://169.254.169.254/latest/meta-data/"))).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://[::ffff:169.254.169.254]/"))).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://[::ffff:a9fe:a9fe]/"))).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://metadata.google.internal/computeMetadata/v1/"))).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://[fe80::1]/"))).toThrow()

    const externalOrigin = new URL("https://public.example.org/start")
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://127.0.0.1:49474/api/info"), externalOrigin)).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://localhost:8000/v1"), externalOrigin)).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("http://10.0.0.5:8000/v1"), externalOrigin)).toThrow()
    expect(() => NetworkProxy.assertSafeFetchUrl(new URL("https://other.example.org/next"), externalOrigin)).not.toThrow()
  })
})
