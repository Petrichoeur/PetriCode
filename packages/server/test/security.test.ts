import { expect } from "bun:test"
import path from "node:path"
import fs from "node:fs/promises"
import { CodeModeApi } from "@opencode/core/codemode/api"
import { Context, Effect, Exit, Layer } from "effect"
import { HttpEffect, HttpRouter, HttpServer } from "effect/http"
import { tmpdir } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { createRoutes } from "../src/routes"

it.live("enforces auth hardening, blocks residual pairing/wellknown routes, and isolates CodeModeApi from /api/credential", () =>
  Effect.gen(function* () {
    const root = yield* Effect.acquireDisposable(Effect.promise(() => tmpdir("petricode-server-sec-")))
    const directory = path.join(root.path, "project")
    yield* Effect.promise(() => fs.mkdir(directory))
    const app = yield* Layer.build(
      createRoutes({
        app: { version: "test-version" },
        database: { path: ":memory:" },
        config: { project: false, directory: root.path },
        models: { fetch: false },
        fs: { filewatcher: false },
        password: "secret",
      }).pipe(Layer.provide(HttpServer.layerServices)),
    )
    const handler = Context.get(app, HttpRouter.HttpRouter).asHttpEffect().pipe(HttpEffect.toWebHandlerWith(app))
    const authHeader = `Basic ${btoa("opencode:secret")}`

    // Reject query-string ?auth_token=... authentication
    const queryTokenToken = btoa("opencode:secret")
    const queryAuthRes = yield* Effect.promise(() =>
      handler(new Request(`http://localhost/api/info?auth_token=${encodeURIComponent(queryTokenToken)}`)),
    )
    expect(queryAuthRes.status).toBe(401)

    // Disable server.pair and server.connect
    const pairRes = yield* Effect.promise(() =>
      handler(new Request("http://localhost/api/pair", { method: "POST", headers: { authorization: authHeader } })),
    )
    expect(pairRes.status).toBe(401)

    const connectRes = yield* Effect.promise(() =>
      handler(new Request("http://localhost/auth/connect/fake-code", { headers: { authorization: authHeader } })),
    )
    expect(connectRes.status).toBe(401)

    const unauthConnectRes = yield* Effect.promise(() => handler(new Request("http://localhost/auth/connect/fake-code")))
    expect(unauthConnectRes.status).toBe(401)

    // Disable remote .well-known discovery
    const wkRes = yield* Effect.promise(() =>
      handler(
        new Request("http://localhost/api/experimental/integration/wellknown", {
          method: "POST",
          headers: { authorization: authHeader, "content-type": "application/json" },
          body: JSON.stringify({ url: "https://example.invalid" }),
        }),
      ),
    )
    expect(wkRes.status).toBe(400)

    // Block CodeModeApi internal fetches to /api/credential
    const codeModeApi = Context.get(app, CodeModeApi.Service)
    const credentialExit = yield* Effect.exit(codeModeApi.fetch(new Request("http://opencode.local/api/credential")))
    expect(Exit.isFailure(credentialExit)).toBe(true)
  }),
)
