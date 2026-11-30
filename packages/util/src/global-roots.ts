import os from "os"
import path from "path"

/** The XDG base directories (with explicit PETRICODE_*_DIR enterprise overrides) that root PetriCode's global paths. */
export function roots(app: string, env: NodeJS.ProcessEnv = process.env) {
  const home = env.PETRICODE_HOME || env.PETRICODE_TEST_HOME || os.homedir()
  const dataBase = env.XDG_DATA_HOME || (home ? path.join(home, ".local", "share") : undefined)
  const cacheBase = env.XDG_CACHE_HOME || (home ? path.join(home, ".cache") : undefined)
  const configBase = env.XDG_CONFIG_HOME || (home ? path.join(home, ".config") : undefined)
  const stateBase = env.XDG_STATE_HOME || (home ? path.join(home, ".local", "state") : undefined)
  return {
    data: env.PETRICODE_DATA_DIR || path.join(dataBase!, app),
    cache: env.PETRICODE_CACHE_DIR || path.join(cacheBase!, app),
    config: env.PETRICODE_CONFIG_DIR || path.join(configBase!, app),
    state: env.PETRICODE_STATE_DIR || path.join(stateBase!, app),
    tmp: env.PETRICODE_TMP_DIR || path.join(os.tmpdir(), app),
  }
}
