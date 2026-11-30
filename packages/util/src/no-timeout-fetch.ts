import { NetworkProxy } from "./network-proxy.js"

const enterpriseFetch = NetworkProxy.makeFetch(fetch)

// Bun's fetch aborts requests after its default idle deadline (about five minutes). Clients that
// hold requests open for long-running work (session waits, event streams, plugin commands,
// shell calls) opt out while keeping every other init option, including `signal`.
export const noTimeoutFetch = ((request: Parameters<typeof fetch>[0], init?: RequestInit) =>
  enterpriseFetch(request, { ...init, timeout: false } as BunFetchRequestInit)) as typeof fetch
