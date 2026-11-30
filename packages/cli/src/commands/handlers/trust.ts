import { EOL } from "node:os"
import path from "node:path"
import { Effect, Option } from "effect"
import { ProjectTrust } from "@opencode/util/project-trust"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"

export default Runtime.handler(
  Commands.commands.trust,
  Effect.fn("cli.trust")(function* (input) {
    if (input.list) {
      const entries = ProjectTrust.list()
      if (entries.length === 0) {
        process.stdout.write(`Aucun projet approuvé.${EOL}`)
        return
      }
      process.stdout.write(entries.join(EOL) + EOL)
      return
    }
    const target = path.resolve(Option.getOrElse(input.directory, () => process.cwd()))
    const trusted = ProjectTrust.trust(target)
    process.stdout.write(`Projet approuvé : ${trusted}${EOL}`)
  }),
)
