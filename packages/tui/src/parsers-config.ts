import { existsSync, readdirSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import type { FiletypeParserOptions } from "@opentui/core"

// OpenTUI includes built-in parsers for Markdown, JavaScript, and TypeScript.
// To remain 100% air-gapped and zero-phone-home, PetriCode never fetches remote `.wasm` / `.scm` grammars from GitHub.
// Optional additional grammars can be placed locally in `PETRICODE_PARSERS_DIR`, `~/.cache/petricode/parsers`,
// or `/etc/petricode/parsers` using `<filetype>.wasm` + `<filetype>.highlights.scm` (and optional `<filetype>.locals.scm`).
function discoverLocalParsers(): FiletypeParserOptions[] {
  const home = process.env.PETRICODE_HOME || os.homedir()
  const cacheBase = process.env.PETRICODE_CACHE_DIR || path.join(home, ".cache", "petricode")
  const systemBase = process.env.PETRICODE_SYSTEM_CONFIG_DIR || "/etc/petricode"
  const directories = [
    process.env.PETRICODE_PARSERS_DIR,
    path.join(cacheBase, "parsers"),
    path.join(systemBase, "parsers"),
  ].filter((dir): dir is string => Boolean(dir?.trim()))

  const seen = new Set<string>()
  const result: FiletypeParserOptions[] = []

  for (const directory of directories) {
    const resolved = path.resolve(directory)
    if (!existsSync(resolved)) continue
    const entries = readdirSync(resolved)
    for (const entry of entries) {
      if (!entry.endsWith(".wasm")) continue
      const filetype = entry.slice(0, -".wasm".length)
      if (!filetype || seen.has(filetype)) continue
      const highlightsPath = path.join(resolved, `${filetype}.highlights.scm`)
      if (!existsSync(highlightsPath)) continue
      const localsPath = path.join(resolved, `${filetype}.locals.scm`)
      seen.add(filetype)
      result.push({
        filetype,
        wasm: path.join(resolved, entry),
        queries: {
          highlights: [highlightsPath],
          ...(existsSync(localsPath) ? { locals: [localsPath] } : {}),
        },
      })
    }
  }
  return result
}

export default {
  parsers: discoverLocalParsers(),
}
