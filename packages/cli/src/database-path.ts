import path from "node:path"
import { OPENCODE_CHANNEL } from "./version"

export function databasePath(data: string) {
  const filename =
    process.env.PETRICODE_DB ??
    (["latest", "dev", "beta", "next", "prod"].includes(OPENCODE_CHANNEL) ||
    process.env.PETRICODE_DISABLE_CHANNEL_DB === "1" ||
    process.env.PETRICODE_DISABLE_CHANNEL_DB === "true"
      ? "petricode.db"
      : `petricode-${OPENCODE_CHANNEL.replace(/[^a-zA-Z0-9._-]/g, "-")}.db`)
  return filename === ":memory:" ? filename : path.resolve(data, filename)
}
