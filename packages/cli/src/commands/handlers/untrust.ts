import { EOL } from "node:os"
import path from "node:path"
import { Effect, Option } from "effect"
import { ProjectTrust } from "@opencode/util/project-trust"
import { Commands } from "../commands"
import { Runtime } from "../../framework/runtime"

export default Runtime.handler(
  Commands.commands.untrust,
  Effect.fn("cli.untrust")(function* (input) {
    const target = path.resolve(Option.getOrElse(input.directory, () => process.cwd()))
    const removed = ProjectTrust.untrust(target)
    process.stdout.write(
      removed ? `Approbation retirée : ${target}${EOL}` : `Ce projet n'était pas approuvé : ${target}${EOL}`,
    )
  }),
)
