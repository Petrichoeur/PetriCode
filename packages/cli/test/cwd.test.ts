import { afterEach, describe, expect, test } from "bun:test"
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { resolveWorkingDirectory } from "../src/util/cwd"

describe("resolveWorkingDirectory", () => {
  const originalCwd = process.cwd()
  const originalPwd = process.env.PWD
  const created: string[] = []

  afterEach(() => {
    process.chdir(originalCwd)
    for (const dir of created.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
    if (originalPwd === undefined) {
      delete process.env.PWD
      return
    }
    process.env.PWD = originalPwd
  })

  test("ignores stale PWD pointing to a different directory", () => {
    const root = mkdtempSync(path.join(tmpdir(), "petricode-cwd-"))
    created.push(root)
    const target = path.join(root, "target")
    const stale = path.join(root, "stale")
    mkdirSync(target, { recursive: true })
    symlinkSync(root, stale)

    process.chdir(target)
    process.env.PWD = stale
    expect(resolveWorkingDirectory()).toBe(process.cwd())
  })

  test("preserves symlink PWD when it resolves to process.cwd()", () => {
    const root = mkdtempSync(path.join(tmpdir(), "petricode-cwd-"))
    created.push(root)
    const link = path.join(root, "link")
    symlinkSync(root, link)

    process.chdir(root)
    process.env.PWD = link
    expect(resolveWorkingDirectory()).toBe(link)
  })
})
