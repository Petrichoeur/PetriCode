import { realpathSync } from "node:fs"

/**
 * Resolves the active working directory, keeping shell `PWD` only when it refers to the same
 * filesystem directory as `process.cwd()` (preserving symlinks while ignoring stale `PWD` values).
 */
export function resolveWorkingDirectory() {
  const cwd = process.cwd()
  const pwd = process.env.PWD
  if (!pwd) return cwd
  try {
    return realpathSync(pwd) === realpathSync(cwd) ? pwd : cwd
  } catch {
    return cwd
  }
}
