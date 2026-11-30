import { NetworkProxy } from "@opencode/util/network-proxy"
import type { Sender, Tls } from "./client-tls.js"

const enterpriseFetch = NetworkProxy.makeFetch(globalThis.fetch)

// Bun's fetch takes the client certificate per request while preserving corporate proxy and custom CA settings.
export function sender(tls: Tls): Sender | undefined {
  return { fetch: enterpriseFetch, init: { tls } }
}

export * as ClientTls from "./client-tls.bun.js"
