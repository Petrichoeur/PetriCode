export * as NetworkProxy from "./network-proxy.js"

import dns from "node:dns/promises"
import { existsSync, readFileSync } from "node:fs"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import tls from "node:tls"

export interface NetworkSettings {
  readonly proxy?: string | false | undefined
  readonly httpProxy?: string | undefined
  readonly httpsProxy?: string | undefined
  readonly noProxy?: string | readonly string[] | undefined
  readonly caCert?: string | readonly string[] | undefined
  readonly tlsRejectUnauthorized?: boolean | undefined
  readonly offline?: boolean | undefined
}

export type Environment = Readonly<Record<string, string | undefined>>

type BunTlsOptions = {
  readonly ca?: string | readonly string[]
  readonly cert?: string
  readonly key?: string
  readonly passphrase?: string
  readonly rejectUnauthorized?: boolean
}

type BunRequestInit = RequestInit & {
  readonly proxy?: string
  readonly tls?: BunTlsOptions
}

let configuredSettings: NetworkSettings | undefined
const pemFileCache = new Map<string, string>()
let cachedAdditiveCaKey = ""
let cachedAdditiveCa: readonly string[] | undefined
const dynamicBypassHosts = new Set<string>()
const MAX_DYNAMIC_BYPASS_HOSTS = 256
const initialNoProxyUpper = process.env.NO_PROXY
const initialNoProxyLower = process.env.no_proxy

export function configure(settings: NetworkSettings | undefined) {
  configuredSettings = settings
  if (dynamicBypassHosts.size > 0) {
    dynamicBypassHosts.clear()
    if (initialNoProxyUpper === undefined) delete process.env.NO_PROXY
    else process.env.NO_PROXY = initialNoProxyUpper
    if (initialNoProxyLower === undefined) delete process.env.no_proxy
    else process.env.no_proxy = initialNoProxyLower
  }
}

export function current(): NetworkSettings | undefined {
  return configuredSettings
}

export function clearCaches() {
  pemFileCache.clear()
  cachedAdditiveCaKey = ""
  cachedAdditiveCa = undefined
}

const envValue = (env: Environment, name: string) => {
  const upper = env[name]?.trim()
  if (upper) return upper
  const lower = env[name.toLowerCase()]?.trim()
  if (lower) return lower
  return undefined
}

const truthyEnv = (value: string | undefined) => {
  if (!value) return false
  const normalized = value.trim().toLowerCase()
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on"
}

export function isOffline(settings: NetworkSettings | undefined = configuredSettings, env: Environment = process.env) {
  if (settings?.offline !== undefined) return settings.offline
  return truthyEnv(envValue(env, "PETRICODE_OFFLINE"))
}

function parseIpv4(host: string): number | undefined {
  const parts = host.split(".")
  if (parts.length !== 4) return undefined
  let result = 0
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return undefined
    const octet = Number(part)
    if (octet < 0 || octet > 255) return undefined
    result = ((result << 8) | octet) >>> 0
  }
  return result
}

function matchesIpv4Cidr(hostIp: number, cidr: string): boolean {
  const slash = cidr.indexOf("/")
  if (slash === -1) return false
  const networkIp = parseIpv4(cidr.slice(0, slash))
  if (networkIp === undefined) return false
  const prefixText = cidr.slice(slash + 1)
  if (!/^\d{1,2}$/.test(prefixText)) return false
  const prefix = Number(prefixText)
  if (prefix < 0 || prefix > 32) return false
  if (prefix === 0) return true
  const mask = (0xffffffff << (32 - prefix)) >>> 0
  return (hostIp & mask) >>> 0 === (networkIp & mask) >>> 0
}

function normalizeHost(hostname: string) {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "")
}

export function isLoopbackHost(hostname: string) {
  const host = normalizeHost(hostname)
  if (host === "localhost" || host === "::1" || host.endsWith(".localhost")) return true
  const ip = parseIpv4(host)
  if (ip === undefined) return false
  return matchesIpv4Cidr(ip, "127.0.0.0/8")
}

function splitNoProxy(value: string | readonly string[] | undefined): string[] {
  if (!value) return []
  if (typeof value === "string")
    return value
      .split(/[\s,]+/)
      .map((entry) => entry.trim())
      .filter(Boolean)
  return value.flatMap((item) => splitNoProxy(item))
}

export function mergedNoProxyEntries(
  settings: NetworkSettings | undefined = configuredSettings,
  env: Environment = process.env,
): string[] {
  return [
    ...new Set([
      "127.0.0.1",
      "localhost",
      "::1",
      ...splitNoProxy(settings?.noProxy),
      ...splitNoProxy(envValue(env, "PETRICODE_NO_PROXY")),
      ...splitNoProxy(envValue(env, "NO_PROXY")),
    ]),
  ]
}

function defaultPort(protocol: string) {
  if (protocol === "https:" || protocol === "wss:") return "443"
  return "80"
}

export function bypassesProxy(url: URL, entries: string | readonly string[] | undefined): boolean {
  const hostname = normalizeHost(url.hostname)
  if (isLoopbackHost(hostname)) return true
  const list = splitNoProxy(entries)
  if (list.length === 0) return false

  const port = url.port || defaultPort(url.protocol)
  const hostIp = parseIpv4(hostname)

  return list.some((raw) => {
    if (!raw) return false
    if (raw === "*") return true
    if (raw.includes("/")) return hostIp !== undefined && matchesIpv4Cidr(hostIp, raw)

    const bracketPort = raw.match(/^\[([^\]]+)\]:(\d+)$/)
    const hostPort = bracketPort ?? (!raw.includes(":") || /^[^:]+:\d+$/.test(raw) ? raw.match(/^(.+?):(\d+)$/) : null)
    if (hostPort?.[2] && hostPort[2] !== port) return false

    const pattern = normalizeHost(hostPort?.[1] ?? raw).replace(/^\*\./, ".")
    if (!pattern) return false
    if (pattern.startsWith(".")) {
      const bare = pattern.slice(1)
      return hostname === bare || hostname.endsWith(pattern)
    }
    if (hostname === pattern) return true
    // Standard curl/Go NO_PROXY behavior: domain entries without a leading dot also match subdomains,
    // except raw IPv4 literals which only match exact IP.
    if (parseIpv4(pattern) !== undefined || pattern.includes(":")) return false
    return hostname.endsWith(`.${pattern}`)
  })
}

export function resolveProxy(
  input: string | URL,
  settings: NetworkSettings | undefined = configuredSettings,
  env: Environment = process.env,
): string | undefined {
  if (settings?.proxy === false) return undefined
  const url = typeof input === "string" ? URL.parse(input) : input
  if (!url) return undefined
  if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "ws:" && url.protocol !== "wss:")
    return undefined
  if (bypassesProxy(url, mergedNoProxyEntries(settings, env))) return undefined

  const explicitCommon = typeof settings?.proxy === "string" && settings.proxy.trim() ? settings.proxy.trim() : undefined
  if (url.protocol === "https:") {
    return (
      settings?.httpsProxy?.trim() ||
      explicitCommon ||
      envValue(env, "PETRICODE_HTTPS_PROXY") ||
      envValue(env, "PETRICODE_PROXY") ||
      envValue(env, "HTTPS_PROXY") ||
      envValue(env, "ALL_PROXY")
    )
  }
  if (url.protocol === "http:") {
    return (
      settings?.httpProxy?.trim() ||
      explicitCommon ||
      envValue(env, "PETRICODE_HTTP_PROXY") ||
      envValue(env, "PETRICODE_PROXY") ||
      envValue(env, "HTTP_PROXY") ||
      envValue(env, "ALL_PROXY")
    )
  }
  if (url.protocol === "wss:") {
    return (
      envValue(env, "WSS_PROXY") ||
      settings?.httpsProxy?.trim() ||
      explicitCommon ||
      envValue(env, "PETRICODE_HTTPS_PROXY") ||
      envValue(env, "PETRICODE_PROXY") ||
      envValue(env, "HTTPS_PROXY") ||
      envValue(env, "ALL_PROXY")
    )
  }
  return (
    envValue(env, "WS_PROXY") ||
    settings?.httpProxy?.trim() ||
    explicitCommon ||
    envValue(env, "PETRICODE_HTTP_PROXY") ||
    envValue(env, "PETRICODE_PROXY") ||
    envValue(env, "HTTP_PROXY") ||
    envValue(env, "ALL_PROXY")
  )
}

function readPemSource(source: string): string | undefined {
  const trimmed = source.trim()
  if (!trimmed) return undefined
  if (trimmed.includes("-----BEGIN CERTIFICATE-----")) return trimmed
  const fileMatch = /^\{file:(.+)\}$/.exec(trimmed)
  const rawPath = fileMatch ? fileMatch[1].trim() : trimmed
  const expanded = rawPath.startsWith("~/") ? path.join(os.homedir(), rawPath.slice(2)) : rawPath
  const filePath = path.resolve(expanded)
  const cached = pemFileCache.get(filePath)
  if (cached !== undefined) return cached
  if (!existsSync(filePath)) return undefined
  const content = readFileSync(filePath, "utf8")
  pemFileCache.set(filePath, content)
  return content
}

export function loadCaCertificates(
  settings: NetworkSettings | undefined = configuredSettings,
  env: Environment = process.env,
): readonly string[] | undefined {
  const configured =
    typeof settings?.caCert === "string"
      ? [settings.caCert]
      : Array.isArray(settings?.caCert)
        ? [...settings.caCert]
        : []
  const sources = [
    ...configured,
    envValue(env, "PETRICODE_CA_CERT"),
    envValue(env, "NODE_EXTRA_CA_CERTS"),
    envValue(env, "SSL_CERT_FILE"),
  ].filter((item): item is string => Boolean(item?.trim()))
  if (sources.length === 0) return undefined

  const uniqueSources = [...new Set(sources)]
  const pems = uniqueSources.flatMap((source) => {
    const content = readPemSource(source)
    return content ? [content] : []
  })
  if (pems.length === 0) return undefined

  const key = pems.join("\n")
  if (key === cachedAdditiveCaKey && cachedAdditiveCa) return cachedAdditiveCa
  cachedAdditiveCaKey = key
  // Combine with system root certificates so custom corporate CAs remain additive.
  cachedAdditiveCa = [...tls.rootCertificates, ...pems]
  return cachedAdditiveCa
}

export function resolveRejectUnauthorized(
  settings: NetworkSettings | undefined = configuredSettings,
  env: Environment = process.env,
): boolean {
  if (settings?.tlsRejectUnauthorized !== undefined) return settings.tlsRejectUnauthorized
  if (truthyEnv(envValue(env, "PETRICODE_TLS_INSECURE"))) return false
  if (envValue(env, "NODE_TLS_REJECT_UNAUTHORIZED") === "0") return false
  return true
}

function hasEnvProxy(env: Environment) {
  return Boolean(
    envValue(env, "HTTP_PROXY") ||
      envValue(env, "HTTPS_PROXY") ||
      envValue(env, "ALL_PROXY") ||
      env.http_proxy ||
      env.https_proxy ||
      env.all_proxy,
  )
}

function ensureHostBypassedInProcessEnv(hostname: string) {
  const host = normalizeHost(hostname)
  if (!host || dynamicBypassHosts.has(host)) return
  if (dynamicBypassHosts.size >= MAX_DYNAMIC_BYPASS_HOSTS) return
  const existing = new Set(
    [process.env.NO_PROXY, process.env.no_proxy]
      .flatMap((value) => (value ?? "").split(","))
      .map((item) => item.trim())
      .filter(Boolean),
  )
  dynamicBypassHosts.add(host)
  if (existing.has(host)) return
  existing.add(host)
  const merged = [...existing].join(",")
  process.env.NO_PROXY = merged
  process.env.no_proxy = merged
}

function extractUrl(input: Request | string | URL): URL | undefined {
  if (input instanceof URL) return input
  if (typeof input === "string") return URL.parse(input) ?? undefined
  return URL.parse(input.url) ?? undefined
}

export function makeFetch(
  baseFetch: (input: Request | string | URL, init?: RequestInit) => Promise<Response> = globalThis.fetch,
  overrideSettings?: () => NetworkSettings | undefined,
): typeof globalThis.fetch {
  const wrapped = (input: Request | string | URL, init?: RequestInit) => {
    const settings = overrideSettings ? overrideSettings() : configuredSettings
    const url = extractUrl(input)
    if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) return baseFetch(input, init)

    const selectedProxy = resolveProxy(url, settings, process.env)
    // Bun's native fetch reads HTTP_PROXY/HTTPS_PROXY from process.env directly, but does not match CIDR blocks or
    // config-defined `noProxy` lists. Registering bypassed hostnames in NO_PROXY/no_proxy keeps internal traffic direct.
    if (!selectedProxy && hasEnvProxy(process.env)) {
      ensureHostBypassedInProcessEnv(url.hostname)
    }

    const isHttps = url.protocol === "https:"
    const ca = isHttps ? loadCaCertificates(settings, process.env) : undefined
    const rejectUnauthorized = isHttps ? resolveRejectUnauthorized(settings, process.env) : true
    const existingInit = (init ?? {}) as BunRequestInit
    const existingTls = existingInit.tls

    const mergedTls: BunTlsOptions | undefined =
      ca || !rejectUnauthorized || existingTls
        ? {
            ...existingTls,
            ...(ca && !existingTls?.ca ? { ca } : {}),
            ...(!rejectUnauthorized && existingTls?.rejectUnauthorized === undefined
              ? { rejectUnauthorized: false }
              : {}),
          }
        : undefined

    if (!selectedProxy && !mergedTls) return baseFetch(input, init)

    const nextInit: BunRequestInit = {
      ...existingInit,
      ...(selectedProxy ? { proxy: selectedProxy } : {}),
      ...(mergedTls ? { tls: mergedTls } : {}),
    }
    return baseFetch(input, nextInit)
  }
  return Object.assign(wrapped, baseFetch) as typeof globalThis.fetch
}

export function diagnostics(
  settings: NetworkSettings | undefined = configuredSettings,
  env: Environment = process.env,
) {
  const sampleHttp = resolveProxy("http://diagnostic.petricode.example/", settings, env)
  const sampleHttps = resolveProxy("https://diagnostic.petricode.example/", settings, env)
  const configuredCa =
    typeof settings?.caCert === "string"
      ? [settings.caCert]
      : Array.isArray(settings?.caCert)
        ? [...settings.caCert]
        : []
  const caSources = [
    ...configuredCa,
    envValue(env, "PETRICODE_CA_CERT"),
    envValue(env, "NODE_EXTRA_CA_CERTS"),
    envValue(env, "SSL_CERT_FILE"),
  ].filter((item): item is string => Boolean(item?.trim()))

  return {
    offline: isOffline(settings, env),
    httpProxy: sampleHttp ?? null,
    httpsProxy: sampleHttps ?? null,
    noProxy: mergedNoProxyEntries(settings, env),
    caSources,
    tlsRejectUnauthorized: resolveRejectUnauthorized(settings, env),
  }
}

const METADATA_HOSTS = new Set([
  "metadata.google.internal",
  "metadata.goog",
  "metadata.azure.internal",
  "instance-data",
])

function extractMappedIpv4(ip: string): string | undefined {
  const lower = normalizeHost(ip)
  if (!lower.startsWith("::ffff:")) return undefined
  const tail = lower.slice("::ffff:".length)
  if (parseIpv4(tail) !== undefined) return tail
  const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail)
  if (!hex) return undefined
  const hi = Number.parseInt(hex[1], 16)
  const lo = Number.parseInt(hex[2], 16)
  return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
}

export function isForbiddenMetadataAddress(ip: string): boolean {
  const normalized = normalizeHost(ip)
  const ipv4Text = extractMappedIpv4(normalized) ?? normalized
  const ipv4 = parseIpv4(ipv4Text)
  if (ipv4 !== undefined) {
    return (
      matchesIpv4Cidr(ipv4, "0.0.0.0/8") ||
      matchesIpv4Cidr(ipv4, "169.254.0.0/16") ||
      matchesIpv4Cidr(ipv4, "224.0.0.0/4") ||
      matchesIpv4Cidr(ipv4, "240.0.0.0/4")
    )
  }
  return (
    normalized === "::" ||
    normalized === "0:0:0:0:0:0:0:0" ||
    normalized.startsWith("fe80:") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("ff") ||
    normalized === "fd00:ec2::254"
  )
}

export function isInternalOrPrivateIp(ip: string): boolean {
  if (isForbiddenMetadataAddress(ip)) return true
  const normalized = normalizeHost(ip)
  const ipv4Text = extractMappedIpv4(normalized) ?? normalized
  const ipv4 = parseIpv4(ipv4Text)
  if (ipv4 !== undefined) {
    return (
      matchesIpv4Cidr(ipv4, "127.0.0.0/8") ||
      matchesIpv4Cidr(ipv4, "10.0.0.0/8") ||
      matchesIpv4Cidr(ipv4, "172.16.0.0/12") ||
      matchesIpv4Cidr(ipv4, "192.168.0.0/16") ||
      matchesIpv4Cidr(ipv4, "100.64.0.0/10")
    )
  }
  return (
    normalized === "::1" ||
    normalized === "0:0:0:0:0:0:0:1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd")
  )
}

function isHostInternalOrigin(url: URL): boolean {
  const host = normalizeHost(url.hostname)
  if (isLoopbackHost(host) || host.endsWith(".internal") || host.endsWith(".local")) return true
  if (net.isIP(host)) return isInternalOrPrivateIp(host)
  return false
}

export function assertSafeFetchUrl(target: URL, initialUrl?: URL) {
  const host = normalizeHost(target.hostname)
  if (METADATA_HOSTS.has(host)) {
    throw new Error(`Blocked SSRF attempt to reserved metadata host: ${target.hostname}`)
  }
  if (net.isIP(host) && isForbiddenMetadataAddress(host)) {
    throw new Error(`Blocked SSRF attempt to reserved network address: ${target.hostname}`)
  }
  if (initialUrl && !isHostInternalOrigin(initialUrl) && isHostInternalOrigin(target)) {
    throw new Error(`Blocked redirect from external URL to private/internal host: ${target.hostname}`)
  }
}

export async function assertSafeResolvedTarget(target: URL, initialUrl?: URL) {
  assertSafeFetchUrl(target, initialUrl)
  if (resolveProxy(target)) return
  const host = normalizeHost(target.hostname)
  if (net.isIP(host)) return
  if (isLoopbackHost(host)) return

  let records: readonly { readonly address: string }[]
  try {
    records = await dns.lookup(host, { all: true })
  } catch {
    return
  }

  const fromExternal = initialUrl ? !isHostInternalOrigin(initialUrl) : !isHostInternalOrigin(target)
  for (const record of records) {
    if (isForbiddenMetadataAddress(record.address)) {
      throw new Error(`Blocked DNS resolution to reserved network address: ${record.address}`)
    }
    if (fromExternal && isInternalOrPrivateIp(record.address)) {
      throw new Error(`Blocked DNS rebinding to private/loopback address: ${record.address}`)
    }
  }
}
