import path from "path"
import fs from "fs"
import os from "os"
import { Context, Effect, Layer } from "effect"
// XDG on runtimes with a home directory; one tmp-rooted directory on workerd.
// The variants resolve through the `workerd` bundle condition, like the
// native-module stubs, so no runtime sniffing happens here.
import { roots } from "#global-roots"
import { Flock } from "./flock.js"
import { makeGlobalNode } from "./effect/app-node.js"

const app = "petricode"
const { data, cache, config, state, tmp } = roots(app)

const paths = {
  get home() {
    return process.env.PETRICODE_HOME ?? process.env.PETRICODE_TEST_HOME ?? os.homedir()
  },
  data,
  bin: process.env.PETRICODE_BIN_DIR || path.join(cache, "bin"),
  log: path.join(data, "log"),
  repos: path.join(data, "repos"),
  cache,
  config,
  state,
  tmp,
}

export const Path = paths

Flock.setGlobal({ state })

export class Service extends Context.Service<Service, Interface>()("@opencode/Global") {}

export interface Interface {
  readonly home: string
  readonly data: string
  readonly cache: string
  readonly config: string
  readonly state: string
  readonly tmp: string
  readonly bin: string
  readonly log: string
  readonly repos: string
}

export function make(input: Partial<Interface> = {}): Interface {
  // The acquired service canonicalizes default tmp; use it instead of Path.tmp for path comparisons.
  const resolved = roots(app)
  const overrides = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined))
  return {
    home: process.env.PETRICODE_HOME ?? process.env.PETRICODE_TEST_HOME ?? os.homedir(),
    data: resolved.data,
    cache: resolved.cache,
    config: resolved.config,
    state: resolved.state,
    tmp: resolved.tmp,
    bin: process.env.PETRICODE_BIN_DIR || path.join(resolved.cache, "bin"),
    log: path.join(resolved.data, "log"),
    repos: path.join(resolved.data, "repos"),
    ...overrides,
  }
}

const acquire = (input: Partial<Interface>) =>
  Effect.gen(function* () {
    const service = Service.of(make(input))
    yield* Effect.promise(() =>
      Promise.all(
        [service.data, service.config, service.state, service.log, service.bin, service.repos, service.tmp].map(
          (directory) => fs.promises.mkdir(directory, { recursive: true }),
        ),
      ),
    )
    const canonicalTmp = yield* Effect.promise(() => fs.promises.realpath(service.tmp))
    return Service.of({ ...service, tmp: input.tmp ?? canonicalTmp })
  })

const layer = Layer.effect(
  Service,
  Effect.suspend(() => {
    const resolved = roots(app)
    return acquire({
      home: process.env.PETRICODE_HOME ?? process.env.PETRICODE_TEST_HOME ?? os.homedir(),
      data: resolved.data,
      cache: resolved.cache,
      config: resolved.config,
      state: resolved.state,
      ...(process.env.PETRICODE_TMP_DIR ? { tmp: resolved.tmp } : {}),
      bin: process.env.PETRICODE_BIN_DIR ?? path.join(resolved.cache, "bin"),
      log: path.join(resolved.data, "log"),
      repos: path.join(resolved.data, "repos"),
    })
  }),
)

export const node = makeGlobalNode({ service: Service, layer: layer, deps: [] })

export const layerWith = (input: Partial<Interface>) => Layer.effect(Service, acquire(input))

export * as Global from "./global.js"
