import { describe, expect, test } from "bun:test"
import fs from "fs"
import os from "os"
import path from "path"
import { pathToFileURL } from "url"
import { Context, Effect, Layer } from "effect"
import { Global } from "../src/global.js"

describe("global", () => {
  test("importing the module does not create directories", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-global-import-"))
    const directories = ["data", "cache", "config", "state", "tmp"].map((directory) => path.join(root, directory))
    const module = pathToFileURL(path.join(import.meta.dir, "../src/global.ts")).href
    const result = Bun.spawnSync({
      cmd: [process.execPath, "-e", `const { Global } = await import(${JSON.stringify(module)}); void Global.Path.tmp`],
      env: {
        ...process.env,
        XDG_DATA_HOME: directories[0],
        XDG_CACHE_HOME: directories[1],
        XDG_CONFIG_HOME: directories[2],
        XDG_STATE_HOME: directories[3],
        // os.tmpdir() reads TMPDIR on POSIX and TEMP on Windows.
        TMPDIR: directories[4],
        TEMP: directories[4],
      },
      stderr: "pipe",
    })

    expect(result.exitCode, result.stderr.toString()).toBe(0)
    directories.forEach((directory) => expect(fs.existsSync(path.join(directory, "petricode"))).toBe(false))
    fs.rmSync(root, { recursive: true, force: true })
  })

  test("building layerWith creates service directories and preserves an explicit tmp", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-global-layer-"))
    const directories = {
      data: path.join(root, "data"),
      config: path.join(root, "config"),
      state: path.join(root, "state"),
      log: path.join(root, "log"),
      bin: path.join(root, "bin"),
      repos: path.join(root, "repos"),
      tmp: path.join(root, "nested", "..", "tmp"),
    }

    const context = await Effect.runPromise(Effect.scoped(Layer.build(Global.layerWith(directories))))

    Object.values(directories).forEach((directory) => expect(fs.statSync(directory).isDirectory()).toBe(true))
    expect(Context.get(context, Global.Service).tmp).toBe(directories.tmp)
    fs.rmSync(root, { recursive: true, force: true })
  })

  test("building a layer with default tmp creates and canonicalizes it", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-global-layer-"))
    const directories = ["data", "cache", "config", "state", "tmp"].map((directory) => path.join(root, directory))
    const module = pathToFileURL(path.join(import.meta.dir, "../src/global.ts")).href
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "-e",
        `
          import { Context, Effect, Layer } from "effect"
          const { Global } = await import(${JSON.stringify(module)})
          const context = await Effect.runPromise(Effect.scoped(Layer.build(Global.layerWith({}))))
          process.stdout.write(Context.get(context, Global.Service).tmp)
        `,
      ],
      cwd: path.join(import.meta.dir, ".."),
      env: {
        ...process.env,
        XDG_DATA_HOME: directories[0],
        XDG_CACHE_HOME: directories[1],
        XDG_CONFIG_HOME: directories[2],
        XDG_STATE_HOME: directories[3],
        // os.tmpdir() reads TMPDIR on POSIX and TEMP on Windows.
        TMPDIR: directories[4],
        TEMP: directories[4],
      },
      stdout: "pipe",
      stderr: "pipe",
    })

    expect(result.exitCode, result.stderr.toString()).toBe(0)
    // The layer canonicalizes through the native realpath, which on Windows also expands 8.3 short
    // names such as RUNNER~1 that the JavaScript realpathSync leaves in place.
    expect(result.stdout.toString()).toBe(fs.realpathSync.native(path.join(directories[4], "petricode")))
    const created = [
      path.join(directories[0], "petricode"),
      path.join(directories[1], "petricode", "bin"),
      path.join(directories[2], "petricode"),
      path.join(directories[3], "petricode"),
      path.join(directories[0], "petricode", "log"),
      path.join(directories[0], "petricode", "repos"),
      path.join(directories[4], "petricode"),
    ]
    created.forEach((directory) => expect(fs.statSync(directory).isDirectory()).toBe(true))
    fs.rmSync(root, { recursive: true, force: true })
  })

  test("honors explicit PETRICODE_*_DIR overrides for restricted environments", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "petricode-env-dirs-"))
    const custom = {
      home: path.join(root, "home"),
      data: path.join(root, "data"),
      cache: path.join(root, "cache"),
      config: path.join(root, "config"),
      state: path.join(root, "state"),
      tmp: path.join(root, "custom-tmp"),
      bin: path.join(root, "custom-bin"),
    }
    fs.mkdirSync(custom.tmp, { recursive: true })
    const module = pathToFileURL(path.join(import.meta.dir, "../src/global.ts")).href
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "-e",
        `
          import { Context, Effect, Layer } from "effect"
          const { Global } = await import(${JSON.stringify(module)})
          const { LayerNode } = await import(${JSON.stringify(pathToFileURL(path.join(import.meta.dir, "../src/effect/layer-node.ts")).href)})
          const context = await Effect.runPromise(Effect.scoped(Layer.build(LayerNode.compile(Global.node))))
          const g = Context.get(context, Global.Service)
          process.stdout.write(JSON.stringify({ home: g.home, data: g.data, cache: g.cache, config: g.config, state: g.state, tmp: g.tmp, bin: g.bin }))
        `,
      ],
      cwd: path.join(import.meta.dir, ".."),
      env: {
        ...process.env,
        PETRICODE_HOME: custom.home,
        PETRICODE_DATA_DIR: custom.data,
        PETRICODE_CACHE_DIR: custom.cache,
        PETRICODE_CONFIG_DIR: custom.config,
        PETRICODE_STATE_DIR: custom.state,
        PETRICODE_TMP_DIR: custom.tmp,
        PETRICODE_BIN_DIR: custom.bin,
      },
      stdout: "pipe",
      stderr: "pipe",
    })

    expect(result.exitCode, result.stderr.toString()).toBe(0)
    const parsed = JSON.parse(result.stdout.toString()) as Record<string, string>
    expect(parsed.home).toBe(custom.home)
    expect(parsed.data).toBe(custom.data)
    expect(parsed.cache).toBe(custom.cache)
    expect(parsed.config).toBe(custom.config)
    expect(parsed.state).toBe(custom.state)
    expect(parsed.bin).toBe(custom.bin)
    expect(parsed.tmp).toBe(fs.realpathSync.native(custom.tmp))
    fs.rmSync(root, { recursive: true, force: true })
  })
})
