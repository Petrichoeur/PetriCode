export * as Iroh from "./iroh.js"

import { Context, Effect } from "effect"
import { Link } from "./link.js"

export const Testing = Context.Reference<{
  readonly offline: boolean
  readonly load: () => Promise<undefined>
  readonly watch: (endpoint: unknown) => void
}>("@opencode/MachineIroh/Testing", {
  defaultValue: () => ({ offline: false, load: async () => undefined, watch: () => {} }),
})

// P2P Iroh transport is disabled in PetriCode for security and minimal dependencies.
export const listen = Effect.fn("Iroh.listen")(function* (_admit: Effect.Effect<boolean>) {
  return yield* Effect.fail(new Error("Iroh P2P transport is disabled in PetriCode"))
})

export const carrier = (_stream: unknown, _drop: () => void): Link.Carrier => ({
  send: () => Effect.void,
  receive: Effect.fail(new Link.Closed()),
})
