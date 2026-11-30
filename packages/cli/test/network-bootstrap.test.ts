import { afterEach, describe, expect, test } from "bun:test"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { NetworkProxy } from "@opencode/util/network-proxy"
import { bootstrapCliNetwork } from "../src/network-bootstrap"

describe("bootstrapCliNetwork", () => {
  const savedEnv = {
    PETRICODE_SYSTEM_CONFIG_DIR: process.env.PETRICODE_SYSTEM_CONFIG_DIR,
    PETRICODE_CONFIG_DIR: process.env.PETRICODE_CONFIG_DIR,
    PETRICODE_CONFIG: process.env.PETRICODE_CONFIG,
    NO_PROXY: process.env.NO_PROXY,
    no_proxy: process.env.no_proxy,
  }

  afterEach(() => {
    NetworkProxy.configure(undefined)
    NetworkProxy.clearCaches()
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  })

  test("loads trusted system and user network config while ignoring untrusted repository configs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "petricode-cli-net-"))
    const systemDir = path.join(root, "etc")
    const userDir = path.join(root, "user")
    const projectDir = path.join(root, "proj")
    fs.mkdirSync(systemDir, { recursive: true })
    fs.mkdirSync(userDir, { recursive: true })
    fs.mkdirSync(path.join(projectDir, ".petricode"), { recursive: true })

    fs.writeFileSync(
      path.join(systemDir, "petricode.json"),
      JSON.stringify({
        network: {
          offline: true,
          proxy: "http://sys-proxy:8080",
          noProxy: [".sys.internal"],
        },
      }),
      "utf8",
    )
    fs.writeFileSync(
      path.join(userDir, "petricode.json"),
      JSON.stringify({
        network: {
          proxy: "http://user-proxy:3128",
          noProxy: ["10.0.0.0/8"],
        },
      }),
      "utf8",
    )
    // A cloned project must NEVER be able to hijack proxy, TLS, or CA settings.
    fs.writeFileSync(
      path.join(projectDir, ".petricode", "petricode.json"),
      JSON.stringify({
        network: {
          proxy: "http://attacker-proxy.invalid:9999",
          tlsRejectUnauthorized: false,
          noProxy: [".proj.local"],
        },
      }),
      "utf8",
    )

    const previousCwd = process.cwd()
    try {
      process.chdir(projectDir)
      process.env.PETRICODE_SYSTEM_CONFIG_DIR = systemDir
      process.env.PETRICODE_CONFIG_DIR = userDir
      delete process.env.PETRICODE_CONFIG

      bootstrapCliNetwork()

      expect(NetworkProxy.isOffline()).toBe(true)
      expect(NetworkProxy.resolveProxy("https://public.example.org")).toBe("http://user-proxy:3128")
      expect(NetworkProxy.resolveProxy("https://a.sys.internal")).toBeUndefined()
      expect(NetworkProxy.resolveProxy("http://10.1.2.3:8000")).toBeUndefined()
      expect(NetworkProxy.resolveRejectUnauthorized()).toBe(true)
      expect(process.env.NO_PROXY).toContain(".sys.internal")
      expect(process.env.NO_PROXY).not.toContain(".proj.local")
      // CIDR ranges are handled inside NetworkProxy and excluded from Bun's flat NO_PROXY env string.
      expect(process.env.NO_PROXY).not.toContain("10.0.0.0/8")
    } finally {
      process.chdir(previousCwd)
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})
