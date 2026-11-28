import { Config } from "effect"

export const password = Config.Redacted("PETRICODE_PASSWORD").pipe(
  Config.orElse(() => Config.Redacted("PETRICODE_SERVER_PASSWORD")),
  Config.withDefault(undefined),
)

export function session() {
  return Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] =>
        entry[1] !== undefined && entry[0] !== "PETRICODE_PASSWORD" && entry[0] !== "PETRICODE_SERVER_PASSWORD",
    ),
  )
}

export * as Env from "./env"
