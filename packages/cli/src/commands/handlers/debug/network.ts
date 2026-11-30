import { EOL } from "os"
import { existsSync } from "fs"
import path from "path"
import { Effect, Option } from "effect"
import { OpenCode } from "@opencode/client"
import { Service } from "@opencode/client/effect/service"
import { NetworkProxy, type NetworkSettings } from "@opencode/util/network-proxy"
import { Commands } from "../../commands"
import { Runtime } from "../../../framework/runtime"
import { ServerConnection } from "../../../services/server-connection"
import { redactConfig } from "./redact"

const toList = (value: string | readonly string[] | undefined): string[] =>
  value === undefined ? [] : typeof value === "string" ? [value] : [...value]

export default Runtime.handler(
  Commands.commands.debug.commands.network,
  Effect.fn("cli.debug.network")(function* (input) {
    const { endpoint } = yield* ServerConnection.resolve()
    const client = OpenCode.make({ baseUrl: endpoint.url, headers: Service.headers(endpoint) })
    const entries = yield* Effect.promise(() => client.config.get({ location: { directory: process.cwd() } }))
    const networks = entries
      .filter(
        (entry): entry is Extract<typeof entry, { readonly type: "document" }> =>
          entry.type === "document" && entry.info.network !== undefined,
      )
      .map((entry) => entry.info.network!)

    const merged: NetworkSettings | undefined =
      networks.length === 0
        ? undefined
        : {
            proxy: networks.findLast((item) => item.proxy !== undefined)?.proxy,
            httpProxy: networks.findLast((item) => item.httpProxy !== undefined)?.httpProxy,
            httpsProxy: networks.findLast((item) => item.httpsProxy !== undefined)?.httpsProxy,
            noProxy: [...new Set(networks.flatMap((item) => toList(item.noProxy)))],
            caCert: [...new Set(networks.flatMap((item) => toList(item.caCert)))],
            tlsRejectUnauthorized: networks.findLast((item) => item.tlsRejectUnauthorized !== undefined)
              ?.tlsRejectUnauthorized,
            offline: networks.findLast((item) => item.offline !== undefined)?.offline,
          }

    const summary = NetworkProxy.diagnostics(merged, process.env)
    const targetUrl = Option.getOrUndefined(input.url)
    const routeCheck = targetUrl
      ? (() => {
          const resolvedProxy = NetworkProxy.resolveProxy(targetUrl, merged, process.env)
          return {
            url: targetUrl,
            mode: resolvedProxy ? "proxy" : "direct",
            proxy: resolvedProxy ?? null,
          }
        })()
      : undefined

    const caStatus = summary.caSources.map((source) => {
      if (source.includes("-----BEGIN CERTIFICATE-----")) return { source: "<inline PEM>", readable: true }
      const resolved = path.resolve(source.replace(/^\{file:(.+)\}$/, "$1"))
      return { source: resolved, readable: existsSync(resolved) }
    })

    const output = redactConfig({
      offline: summary.offline,
      httpProxy: summary.httpProxy,
      httpsProxy: summary.httpsProxy,
      noProxy: summary.noProxy,
      caCertificates: caStatus,
      tlsRejectUnauthorized: summary.tlsRejectUnauthorized,
      systemConfigDir: process.env.PETRICODE_SYSTEM_CONFIG_DIR ?? "/etc/petricode",
      ...(routeCheck ? { testRoute: routeCheck } : {}),
    })

    process.stdout.write(JSON.stringify(output, null, 2) + EOL)
  }),
)
