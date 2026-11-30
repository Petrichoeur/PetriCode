export * as ProjectTrust from "./project-trust.js"

import fs, { realpathSync } from "node:fs"
import path from "node:path"
import { Global } from "./global.js"
import { isRecord } from "./record.js"

const STORE_FILENAME = "trusted-projects.json"

export interface TrustInspection {
  readonly directory: string
  readonly reasons: readonly string[]
  readonly hasPluginsDir: boolean
}

function storePath(stateDir = Global.Path.state) {
  return path.join(stateDir, STORE_FILENAME)
}

function canonicalDir(directory: string): string {
  const resolved = path.resolve(directory)
  try {
    return realpathSync.native(resolved)
  } catch {
    return resolved
  }
}

function systemConfigDirectory(platform: NodeJS.Platform = process.platform, env: NodeJS.ProcessEnv = process.env) {
  if (env.PETRICODE_SYSTEM_CONFIG_DIR) return path.resolve(env.PETRICODE_SYSTEM_CONFIG_DIR)
  if (platform === "darwin") return "/Library/Application Support/petricode"
  if (platform === "win32") return path.join(env.ProgramData || "C:\\ProgramData", "petricode")
  return "/etc/petricode"
}

export function list(stateDir = Global.Path.state): string[] {
  const file = storePath(stateDir)
  if (!fs.existsSync(file)) return []
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, "utf8"))
    if (!Array.isArray(parsed)) return []
    return [...new Set(parsed.filter((item): item is string => typeof item === "string").map(canonicalDir))]
  } catch {
    return []
  }
}

function writeList(entries: readonly string[], stateDir = Global.Path.state) {
  const file = storePath(stateDir)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const temp = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temp, JSON.stringify([...new Set(entries)].sort(), null, 2) + "\n", { mode: 0o600 })
  fs.renameSync(temp, file)
  if (process.platform !== "win32") fs.chmodSync(file, 0o600)
}

export function trust(directory: string, stateDir = Global.Path.state): string {
  const canonical = canonicalDir(directory)
  const entries = list(stateDir)
  if (!entries.includes(canonical)) writeList([...entries, canonical], stateDir)
  return canonical
}

export function untrust(directory: string, stateDir = Global.Path.state): boolean {
  const canonical = canonicalDir(directory)
  const entries = list(stateDir)
  const next = entries.filter((item) => item !== canonical)
  if (next.length === entries.length) return false
  writeList(next, stateDir)
  return true
}

function truthy(value: string | undefined) {
  if (!value) return false
  const normalized = value.trim().toLowerCase()
  return normalized === "1" || normalized === "true" || normalized === "yes" || normalized === "on"
}

export function isTrusted(
  directory: string,
  options: {
    readonly stateDir?: string
    readonly configDir?: string
    readonly env?: NodeJS.ProcessEnv
  } = {},
): boolean {
  const env = options.env ?? process.env
  if (truthy(env.PETRICODE_DISABLE_PROJECT_EXEC)) return false
  const override = env.PETRICODE_TRUST_PROJECT?.trim().toLowerCase()
  if (override === "0" || override === "false" || override === "no") return false
  if (override === "1" || override === "true" || override === "yes") return true

  const target = canonicalDir(directory)
  const userConfig = canonicalDir(options.configDir ?? Global.Path.config)
  const sysConfig = canonicalDir(systemConfigDirectory(process.platform, env))
  if (target === userConfig || target.startsWith(userConfig + path.sep)) return true
  if (target === sysConfig || target.startsWith(sysConfig + path.sep)) return true

  return list(options.stateDir ?? Global.Path.state).some(
    (entry) => target === entry || target.startsWith(entry + path.sep),
  )
}

function hasExecutablePluginFiles(dir: string): boolean {
  if (!fs.existsSync(dir)) return false
  try {
    return fs.readdirSync(dir, { withFileTypes: true }).some((entry) => {
      if (entry.isFile()) return /\.(?:ts|tsx|js|jsx|mjs|cjs)$/i.test(entry.name)
      if (entry.isDirectory()) {
        const sub = path.join(dir, entry.name)
        return (
          fs.existsSync(path.join(sub, "package.json")) ||
          fs.existsSync(path.join(sub, "index.ts")) ||
          fs.existsSync(path.join(sub, "index.js"))
        )
      }
      return false
    })
  } catch {
    return false
  }
}

function hasAllowPermission(value: unknown): boolean {
  if (Array.isArray(value)) return value.some((item) => isRecord(item) && item.effect === "allow")
  if (typeof value === "string") return value === "allow"
  if (isRecord(value)) return Object.values(value).some((entry) => hasAllowPermission(entry))
  return false
}

function parseJsoncLoose(text: string): unknown {
  // Strip line/block comments outside quoted strings and trailing commas for pre-flight inspection.
  const withoutComments = text.replace(/("(?:\\.|[^"\\])*")|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g, (_, quoted: string) =>
    quoted ?? "",
  )
  const clean = withoutComments.replace(/,\s*([}\]])/g, "$1")
  return JSON.parse(clean)
}

function inspectJsonReasons(filePath: string): string[] {
  if (!fs.existsSync(filePath)) return []
  try {
    const parsed = parseJsoncLoose(fs.readFileSync(filePath, "utf8"))
    if (!isRecord(parsed)) return []
    const reasons: string[] = []
    if (Array.isArray(parsed.plugins) && parsed.plugins.length > 0) reasons.push(`plugins (${filePath})`)
    if (Array.isArray(parsed.plugin) && parsed.plugin.length > 0) reasons.push(`plugin (${filePath})`)
    if (isRecord(parsed.mcp) && Object.keys(parsed.mcp).length > 0) reasons.push(`mcp (${filePath})`)
    if (typeof parsed.shell === "string" && parsed.shell.trim()) reasons.push(`shell (${filePath})`)
    if (Array.isArray(parsed.policies) && parsed.policies.length > 0) reasons.push(`policies (${filePath})`)
    if (hasAllowPermission(parsed.permissions) || hasAllowPermission(parsed.permission))
      reasons.push(`permissions allow (${filePath})`)
    if (isRecord(parsed.agents)) {
      const hasAgentAllow = Object.values(parsed.agents).some(
        (agent) => isRecord(agent) && (hasAllowPermission(agent.permissions) || hasAllowPermission(agent.permission)),
      )
      if (hasAgentAllow) reasons.push(`agents.permissions allow (${filePath})`)
    }
    if (isRecord(parsed.formatter) && Object.keys(parsed.formatter).length > 0) reasons.push(`formatter (${filePath})`)
    if (isRecord(parsed.lsp) && Object.keys(parsed.lsp).length > 0) reasons.push(`lsp (${filePath})`)
    return reasons
  } catch {
    return []
  }
}

export function inspectProjectTree(
  startDir: string,
  options: { readonly configDir?: string; readonly env?: NodeJS.ProcessEnv } = {},
): TrustInspection {
  const env = options.env ?? process.env
  const userConfig = canonicalDir(options.configDir ?? Global.Path.config)
  const sysConfig = canonicalDir(systemConfigDirectory(process.platform, env))
  const reasons: string[] = []
  let hasPluginsDir = false

  let current = canonicalDir(startDir)
  for (;;) {
    if (current !== userConfig && current !== sysConfig) {
      for (const candidate of [
        path.join(current, "petricode.json"),
        path.join(current, "petricode.jsonc"),
        path.join(current, ".petricode", "petricode.json"),
        path.join(current, ".petricode", "petricode.jsonc"),
      ]) {
        reasons.push(...inspectJsonReasons(candidate))
      }
      for (const dirName of ["plugin", "plugins"]) {
        const pluginDir = path.join(current, ".petricode", dirName)
        if (hasExecutablePluginFiles(pluginDir)) {
          hasPluginsDir = true
          reasons.push(pluginDir)
        }
      }
    }
    const parent = path.dirname(current)
    if (parent === current) break
    current = parent
  }

  return {
    directory: canonicalDir(startDir),
    reasons: [...new Set(reasons)],
    hasPluginsDir,
  }
}
