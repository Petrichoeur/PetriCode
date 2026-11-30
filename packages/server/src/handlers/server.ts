import { hostname } from "node:os"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { PersistentPty } from "@opencode/core/persistent-pty"
import { UnauthorizedError } from "@opencode/protocol/errors"
import { Api } from "../api"
import { ServerInfo } from "../server-info"

export const ServerHandler = HttpApiBuilder.group(Api, "server.server", (handlers) =>
  Effect.gen(function* () {
    return handlers
      .handle("server.info", () =>
        Effect.gen(function* () {
          const info = yield* ServerInfo.Service
          return {
            version: info.app.version ?? "unknown",
            pid: process.pid ?? 0,
            hostname: hostname() || undefined,
            urls: info.urls(),
            paths: info.paths,
            capabilities: { persistentPty: PersistentPty.available },
          }
        }),
      )
      .handle("server.pair", () => Effect.fail(new UnauthorizedError({ message: "Remote pairing is disabled in PetriCode" })))
      .handle(
        "server.connect",
        Effect.fn(function* () {
          return yield* new UnauthorizedError({ message: "Remote pairing is disabled in PetriCode" })
        }),
      )
  }),
)
