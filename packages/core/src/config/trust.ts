export * as ConfigTrust from "./trust.js"

import { Info } from "@opencode/schema/config"
import { ProjectTrust } from "@opencode/util/project-trust"

export const list = ProjectTrust.list
export const trust = ProjectTrust.trust
export const untrust = ProjectTrust.untrust
export const isTrusted = ProjectTrust.isTrusted
export const inspectProjectTree = ProjectTrust.inspectProjectTree

export function sanitizeProjectInfo(
  info: Info,
  trusted: boolean,
): { readonly info: Info; readonly stripped: readonly string[] } {
  const stripped: string[] = []
  const nextFields: Record<string, unknown> = { ...info }

  // `network` (proxy, CA certs, TLS flags) can NEVER be overridden by a repository config.
  if (info.network !== undefined) {
    stripped.push("network")
    delete nextFields.network
  }

  if (!trusted) {
    if (info.plugins !== undefined) {
      stripped.push("plugins")
      delete nextFields.plugins
    }
    if (info.mcp !== undefined) {
      stripped.push("mcp")
      delete nextFields.mcp
    }
    if (info.shell !== undefined) {
      stripped.push("shell")
      delete nextFields.shell
    }
    if (info.policies !== undefined) {
      stripped.push("policies")
      delete nextFields.policies
    }
    if (info.formatter !== undefined) {
      stripped.push("formatter")
      delete nextFields.formatter
    }
    if (info.lsp !== undefined) {
      stripped.push("lsp")
      delete nextFields.lsp
    }
    if (info.permissions !== undefined) {
      const safeRules = info.permissions.filter((rule) => rule.effect !== "allow")
      if (safeRules.length !== info.permissions.length) stripped.push("permissions(allow)")
      if (safeRules.length > 0) nextFields.permissions = safeRules
      else delete nextFields.permissions
    }
    if (info.agents !== undefined) {
      let agentStripped = false
      const sanitizedAgents = Object.fromEntries(
        Object.entries(info.agents).map(([name, agent]) => {
          if (!agent.permissions) return [name, agent]
          const safeRules = agent.permissions.filter((rule) => rule.effect !== "allow")
          if (safeRules.length !== agent.permissions.length) agentStripped = true
          return [name, { ...agent, permissions: safeRules }]
        }),
      )
      if (agentStripped) stripped.push("agents.permissions(allow)")
      nextFields.agents = sanitizedAgents
    }
  }

  if (stripped.length === 0) return { info, stripped }
  return { info: new Info(nextFields as ConstructorParameters<typeof Info>[0]), stripped }
}
