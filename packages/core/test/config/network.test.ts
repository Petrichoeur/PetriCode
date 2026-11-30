import { afterEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { Effect } from "effect"
import { LayerNode } from "@opencode/util/effect/layer-node"
import { Global } from "@opencode/util/global"
import { NetworkProxy } from "@opencode/util/network-proxy"
import { Config } from "../../src/config.js"
import { AppNodeBuilder } from "../../src/effect/app-node-builder.js"
import { Location } from "../../src/location.js"
import { RipgrepBinary } from "../../src/ripgrep/binary.js"
import { tempLocationLayer } from "../fixture/location.js"

describe("Enterprise network & offline hardening", () => {
  afterEach(() => {
    NetworkProxy.configure(undefined)
    NetworkProxy.clearCaches()
  })

  test("Config merges network settings from petricode.json and applies them to NetworkProxy", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "petricode-net-cfg-"))
    const caPath = path.join(dir, "corp-ca.pem")
    const fakePem = "-----BEGIN CERTIFICATE-----\nMIIBCORPCA\n-----END CERTIFICATE-----"
    fs.writeFileSync(caPath, fakePem, "utf8")
    const cfgPath = path.join(dir, "petricode.json")
    fs.writeFileSync(
      cfgPath,
      JSON.stringify({
        network: {
          offline: true,
          proxy: "http://proxy.corp.internal:8080",
          noProxy: [".corp.internal", "10.0.0.0/8"],
          caCert: caPath,
          tlsRejectUnauthorized: true,
        },
      }),
      "utf8",
    )

    try {
      const layer = AppNodeBuilder.build(LayerNode.group([Config.node]), [
        Location.node.replace(tempLocationLayer),
        Config.node.replace(Config.configured({ project: false, global: false, system: false, file: cfgPath })),
      ])

      const entries = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const cfg = yield* Config.Service
            return yield* cfg.entries()
          }).pipe(Effect.provide(layer)),
        ),
      )

      const merged = Config.mergeNetwork(entries)
      expect(merged?.offline).toBe(true)
      expect(merged?.proxy).toBe("http://proxy.corp.internal:8080")
      expect(NetworkProxy.isOffline()).toBe(true)
      expect(NetworkProxy.resolveProxy("https://external.example.org")).toBe("http://proxy.corp.internal:8080")
      expect(NetworkProxy.resolveProxy("https://vllm.corp.internal:8000/v1")).toBeUndefined()
      expect(NetworkProxy.resolveProxy("http://10.1.2.3:8000/v1")).toBeUndefined()
      expect(NetworkProxy.loadCaCertificates()?.at(-1)).toBe(fakePem)
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })

  test("RipgrepBinary honors PETRICODE_RIPGREP_PATH and refuses silent downloads offline", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "petricode-rg-offline-"))
    const fakeRg = path.join(dir, process.platform === "win32" ? "rg.exe" : "rg")
    fs.writeFileSync(fakeRg, "#!/bin/sh\necho 15.1.0\n", { mode: 0o755 })

    const prevRg = process.env.PETRICODE_RIPGREP_PATH
    const prevAllow = process.env.PETRICODE_ALLOW_DOWNLOADS
    const prevPath = process.env.PATH
    try {
      process.env.PETRICODE_RIPGREP_PATH = fakeRg
      const layer = AppNodeBuilder.build(LayerNode.group([RipgrepBinary.node]), [
        Global.node.replace(Global.layerWith({ bin: path.join(dir, "empty-bin"), home: dir })),
      ])
      const resolved = await Effect.runPromise(
        Effect.scoped(
          Effect.gen(function* () {
            const binary = yield* RipgrepBinary.Service
            return yield* binary.filepath
          }).pipe(Effect.provide(layer)),
        ),
      )
      expect(resolved).toBe(fakeRg)

      delete process.env.PETRICODE_RIPGREP_PATH
      delete process.env.PETRICODE_ALLOW_DOWNLOADS
      process.env.PATH = path.join(dir, "nonexistent-path")
      const emptyLayer = AppNodeBuilder.build(LayerNode.group([RipgrepBinary.node]), [
        Global.node.replace(Global.layerWith({ bin: path.join(dir, "missing-bin"), home: dir })),
      ])
      await expect(
        Effect.runPromise(
          Effect.scoped(
            Effect.gen(function* () {
              const binary = yield* RipgrepBinary.Service
              return yield* binary.filepath
            }).pipe(Effect.provide(emptyLayer)),
          ),
        ),
      ).rejects.toThrow("PETRICODE_RIPGREP_PATH")
    } finally {
      if (prevRg === undefined) delete process.env.PETRICODE_RIPGREP_PATH
      else process.env.PETRICODE_RIPGREP_PATH = prevRg
      if (prevAllow === undefined) delete process.env.PETRICODE_ALLOW_DOWNLOADS
      else process.env.PETRICODE_ALLOW_DOWNLOADS = prevAllow
      if (prevPath === undefined) delete process.env.PATH
      else process.env.PATH = prevPath
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
