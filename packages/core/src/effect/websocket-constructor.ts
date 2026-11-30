// The platform barrel also exposes Redis and its optional native hash loader, which workerd cannot resolve.
import { WebSocket } from "@effect/platform-node/NodeWS"
import { NetworkProxy, type Environment } from "@opencode/util/network-proxy"
import { HttpProxyAgent } from "http-proxy-agent"
import { HttpsProxyAgent } from "https-proxy-agent"
import { Layer } from "effect"
import { Socket } from "effect/socket"

interface WebSocketOptions extends Socket.WebSocketClientOptions {
  readonly protocols?: string | Array<string>
}

type BunWebSocketConstructor = new (
  url: string,
  options: WebSocketOptions & {
    readonly proxy?: string
    readonly tls?: { readonly ca?: readonly string[]; readonly rejectUnauthorized?: boolean }
  },
) => globalThis.WebSocket

const proxy = (value: string, environment: Environment = process.env) =>
  NetworkProxy.resolveProxy(value, NetworkProxy.current(), environment)

const constructorOptions = (input: Socket.WebSocketConstructorOptions | undefined): WebSocketOptions =>
  typeof input === "string" || Array.isArray(input) ? { protocols: input } : { headers: input?.headers }

const proxyAgent = (url: string, selectedProxy: string | undefined) => {
  if (!selectedProxy) return undefined
  if (url.startsWith("wss:") || selectedProxy.startsWith("https:")) return new HttpsProxyAgent(selectedProxy)
  return new HttpProxyAgent(selectedProxy)
}

const layer = Layer.succeed(Socket.WebSocketConstructor, (url, input) => {
  const config = constructorOptions(input)
  const selectedProxy = proxy(url)
  const isWss = url.startsWith("wss:")
  const ca = isWss ? NetworkProxy.loadCaCertificates() : undefined
  const rejectUnauthorized = isWss ? NetworkProxy.resolveRejectUnauthorized() : true
  if (typeof Bun !== "undefined") {
    // oxlint-disable-next-line typescript-eslint/no-unsafe-type-assertion -- Bun extends the browser constructor with handshake and network options.
    const BunWebSocket = globalThis.WebSocket as unknown as BunWebSocketConstructor
    return new BunWebSocket(url, {
      headers: config.headers,
      protocols: config.protocols,
      ...(selectedProxy ? { proxy: selectedProxy } : {}),
      ...(ca || !rejectUnauthorized
        ? { tls: { ...(ca ? { ca } : {}), ...(!rejectUnauthorized ? { rejectUnauthorized: false } : {}) } }
        : {}),
    })
  }

  const native = {
    headers: config.headers,
    agent: proxyAgent(url, selectedProxy),
    ...(ca ? { ca: [...ca] } : {}),
    ...(!rejectUnauthorized ? { rejectUnauthorized: false } : {}),
    // Reject redirects before headers can cross an origin boundary; the caller safely falls back to HTTP.
    followRedirects: false,
  }
  return config.protocols ? new WebSocket(url, config.protocols, native) : new WebSocket(url, native)
})

export const WebSocketConstructor = { layer, proxy } as const
