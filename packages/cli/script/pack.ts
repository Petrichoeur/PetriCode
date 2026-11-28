#!/usr/bin/env bun
import { $ } from "bun"
import { archiveDir, npmDir } from "@opencode/script/pack"
import { chmod, copyFile, mkdir, rm, utimes } from "node:fs/promises"
import path from "node:path"

// Packs built PetriCode binaries (packages/cli/dist/cli-*) into npm tarballs in dist/npm/
// and standalone archives in dist/archives/ at the repository root.
const dir = path.resolve(import.meta.dir, "..")
const root = path.join(dir, "dist")
const command = "petricode"
const npmPackage = process.env.PETRICODE_NPM_PACKAGE || "@petrichoeur/petricode"
const packagePrefix = `${npmPackage}-`

process.chdir(dir)
await rm(npmDir, { recursive: true, force: true })
await rm(archiveDir, { recursive: true, force: true })
await mkdir(npmDir, { recursive: true })
await mkdir(archiveDir, { recursive: true })

const binaries: Record<string, string> = {}
const directories = new Map<string, string>()

for (const filepath of new Bun.Glob("cli-*/package.json").scanSync({ cwd: root })) {
  const full = path.join(root, filepath)
  const item = await Bun.file(full).json()
  if (typeof item.name !== "string" || !item.name.startsWith(packagePrefix)) continue
  binaries[item.name] = item.version
  directories.set(item.name, path.dirname(full))
}

const versions = new Set(Object.values(binaries))
if (versions.size === 0) {
  throw new Error(`No built binary packages matching ${packagePrefix}* found in ${root}. Run "bun run build" first.`)
}
if (versions.size > 1) {
  throw new Error(`Binary package versions do not match: ${[...versions].join(", ")}`)
}
const version = versions.values().next().value!
console.log(`packing ${npmPackage}@${version}`, binaries)

const wrapperDir = path.join(root, "npm-wrapper")
await rm(wrapperDir, { recursive: true, force: true })
await mkdir(path.join(wrapperDir, "bin"), { recursive: true })
await copyFile(path.join(dir, "bin", "petricode.cjs"), path.join(wrapperDir, "bin", "petricode.cjs"))
await copyFile(path.join(dir, "script", "postinstall.mjs"), path.join(wrapperDir, "postinstall.mjs"))
if (process.platform !== "win32") {
  await chmod(path.join(wrapperDir, "bin", "petricode.cjs"), 0o755)
  await chmod(path.join(wrapperDir, "postinstall.mjs"), 0o755)
}

await Bun.write(
  path.join(wrapperDir, "package.json"),
  JSON.stringify(
    {
      name: npmPackage,
      version,
      description: "PetriCode - Self-hosted vLLM coding agent (CLI & TUI)",
      license: "MIT",
      repository: { type: "git", url: "git+https://github.com/Petrichoeur/PetriCode.git" },
      files: ["bin", "postinstall.mjs"],
      bin: {
        [command]: "./bin/petricode.cjs",
      },
      scripts: {
        postinstall: "node ./postinstall.mjs",
      },
      os: ["darwin", "linux", "win32"],
      cpu: ["arm64", "x64"],
      optionalDependencies: binaries,
    },
    null,
    2,
  ) + "\n",
)

await Promise.all([...directories.values()].map((targetDir) => pack(targetDir)))
await pack(wrapperDir)

await Promise.all(
  [...directories.entries()].map(([name, targetDir]) => {
    const target = name.slice(packagePrefix.length)
    return archive(path.join(targetDir, "bin"), target, command)
  }),
)

console.log(`npm tarballs written to ${npmDir}`)

async function pack(directory: string) {
  if (process.platform !== "win32") await $`chmod -R 755 .`.cwd(directory)
  await $`bun pm pack --destination ${npmDir}`.cwd(directory)
}

async function archive(bin: string, target: string, binary: string) {
  const executable = `${binary}${target.startsWith("windows-") ? ".exe" : ""}`
  const source = path.join(bin, executable)
  if (!(await Bun.file(source).exists()) || !(await Bun.file(source).size)) {
    throw new Error(`Missing binary: ${source}`)
  }
  await chmod(source, 0o755)
  await utimes(source, new Date("1980-01-01T00:00:00Z"), new Date("1980-01-01T00:00:00Z"))
  const extension = target.startsWith("windows-") ? "zip" : "tar.gz"
  const output = path.join(archiveDir, `${binary}-${target}.${extension}`)
  await rm(output, { force: true })
  if (extension === "tar.gz") {
    await $`tar --mtime=@0 --owner=0 --group=0 --numeric-owner -czf ${output} -C ${bin} ${executable}`
  } else {
    await $`zip -X -q ${output} ${executable}`.cwd(bin)
  }
  return output
}
