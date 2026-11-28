#!/usr/bin/env bun
import { $ } from "bun"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { npmDir } from "@opencode/script/pack"

// Installs the locally built PetriCode npm tarballs without contacting any external registry.
const platform = { darwin: "darwin", linux: "linux", win32: "windows" }[os.platform()] ?? os.platform()
const arch = { x64: "x64", arm64: "arm64" }[os.arch()] ?? os.arch()
const npmPackage = process.env.PETRICODE_NPM_PACKAGE || "@petrichoeur/petricode"
const slug = npmPackage.replace(/^@/, "").replace("/", "-")

if (!fs.existsSync(npmDir)) {
  throw new Error(`No local tarballs found in ${npmDir}. Run "bun run build:npm" first.`)
}

const files = fs.readdirSync(npmDir).filter((file) => file.endsWith(".tgz"))
const platformPattern = new RegExp(`^${slug}-${platform}-${arch}(?:-baseline)?(?:-musl)?-\\d`)
const wrapperPattern = new RegExp(`^${slug}-\\d`)

const platformTgz = files.find((file) => platformPattern.test(file))
const wrapperTgz = files.find((file) => wrapperPattern.test(file))
if (!platformTgz || !wrapperTgz) {
  throw new Error(`Missing tarballs for ${platform}-${arch} in ${npmDir}. Run "bun run build:npm" first.`)
}

const prefix =
  process.env.PETRICODE_NPM_PREFIX ??
  (process.platform === "win32" ? undefined : path.join(os.homedir(), ".local"))
const prefixArgs = prefix ? ["--prefix", prefix] : []

await $`npm install -g --offline ${prefixArgs} ${path.join(npmDir, platformTgz)} ${path.join(npmDir, wrapperTgz)}`

const installedBin = prefix
  ? path.join(prefix, process.platform === "win32" ? "" : "bin", process.platform === "win32" ? "petricode.cmd" : "petricode")
  : "petricode"
await $`${installedBin} --version`
