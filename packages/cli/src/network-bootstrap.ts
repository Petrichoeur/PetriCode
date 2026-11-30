import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { parse } from "jsonc-parser"
import { roots } from "@opencode/util/global-roots"
import { NetworkProxy, type NetworkSettings } from "@opencode/util/network-proxy"

type RawNetwork = {
  proxy?: unknown
  httpProxy?: unknown
  httpsProxy?: unknown
  noProxy?: unknown
  caCert?: unknown
  tlsRejectUnauthorized?: unknown
  offline?: unknown
}

function systemConfigDirectory() {
  if (process.env.PETRICODE_SYSTEM_CONFIG_DIR) return path.resolve(process.env.PETRICODE_SYSTEM_CONFIG_DIR)
  if (process.platform === "darwin") return "/Library/Application Support/petricode"
  if (process.platform === "win32") return path.join(process.env.ProgramData || "C:\\ProgramData", "petricode")
  return "/etc/petricode"
}

function expandEnv(value: string) {
  return value.replace(/\{env:([^}]+)\}/g, (_, name: string) => process.env[name] ?? "")
}

function normalizeString(value: unknown): string | undefined {
  return typeof value === "string" ? expandEnv(value) : undefined
}

function normalizeStringList(value: unknown): string[] {
  if (typeof value === "string") return [expandEnv(value)]
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string").map(expandEnv)
  return []
}

function readNetworkFromFile(filePath: string): RawNetwork | undefined {
  if (!fs.existsSync(filePath)) return undefined
  const stat = fs.statSync(filePath)
  if (!stat.isFile()) return undefined
  const parsed: unknown = parse(fs.readFileSync(filePath, "utf8"), undefined, { allowTrailingComma: true })
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined
  const network = (parsed as { network?: unknown }).network
  if (!network || typeof network !== "object" || Array.isArray(network)) return undefined
  return network as RawNetwork
}

function findProjectConfigFiles(startDir: string) {
  const candidates: string[] = []
  let current = path.resolve(startDir)
  for (;;) {
    for (const file of [
      path.join(current, ".petricode", "petricode.json"),
      path.join(current, ".petricode", "petricode.jsonc"),
      path.join(current, "petricode.json"),
      path.join(current, "petricode.jsonc"),
    ]) {
      if (fs.existsSync(file)) candidates.push(file)
    }
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }
  return candidates.toReversed()
}

export function bootstrapCliNetwork(cwd = process.cwd()) {
  const userConfigDir = roots("petricode").config
  const candidateDirs = [systemConfigDirectory(), userConfigDir]
  const files = candidateDirs.flatMap((dir) => [path.join(dir, "petricode.json"), path.join(dir, "petricode.jsonc")])
  if (process.env.PETRICODE_CONFIG) files.push(path.resolve(process.env.PETRICODE_CONFIG))
  const projectEnabled = !["1", "true", "yes"].includes(
    (process.env.PETRICODE_CONFIG_PROJECT_DISABLE ?? process.env.PETRICODE_DISABLE_PROJECT_CONFIG ?? "").toLowerCase(),
  )
  if (projectEnabled) files.push(...findProjectConfigFiles(cwd))

  const docs = files.map(readNetworkFromFile).filter((item): item is RawNetwork => item !== undefined)
  if (docs.length > 0) {
    const noProxy = [...new Set(docs.flatMap((item) => normalizeStringList(item.noProxy)))]
    const caCert = [...new Set(docs.flatMap((item) => normalizeStringList(item.caCert)))]
    const settings: NetworkSettings = {
      proxy: docs
        .map((item) => (item.proxy === false ? false : normalizeString(item.proxy)))
        .findLast((item) => item !== undefined),
      httpProxy: docs.map((item) => normalizeString(item.httpProxy)).findLast((item) => item !== undefined),
      httpsProxy: docs.map((item) => normalizeString(item.httpsProxy)).findLast((item) => item !== undefined),
      noProxy: noProxy.length > 0 ? noProxy : undefined,
      caCert: caCert.length > 0 ? caCert : undefined,
      tlsRejectUnauthorized: docs
        .map((item) => (typeof item.tlsRejectUnauthorized === "boolean" ? item.tlsRejectUnauthorized : undefined))
        .findLast((item) => item !== undefined),
      offline: docs
        .map((item) => (typeof item.offline === "boolean" ? item.offline : undefined))
        .findLast((item) => item !== undefined),
    }
    NetworkProxy.configure(settings)
  }

  // Keep requests to the local service off any proxy and propagate configured non-CIDR bypasses into Bun's NO_PROXY.
  const noProxy = NetworkProxy.mergedNoProxyEntries(NetworkProxy.current(), process.env)
    .filter((entry) => !entry.includes("/"))
    .join(",")
  if (noProxy) {
    process.env.NO_PROXY = noProxy
    process.env.no_proxy = noProxy
  }
  void os.homedir()
}
