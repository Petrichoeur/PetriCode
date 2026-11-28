export * as SkillPlugin from "./skill.js"

import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import { AbsolutePath } from "../schema.js"
import { Skill } from "../skill.js"

export const PetriCodeContent = `# PetriCode

PetriCode is a self-hosted, telemetry-free fork of OpenCode focused on running coding agents against personal vLLM / OpenAI-compatible servers.

## Configuration

PetriCode reads JSON/JSONC configuration from:
- Global: \`~/.config/petricode/petricode.json\` (or \`petricode.jsonc\`)
- Project: \`petricode.json\`, \`petricode.jsonc\`, or \`.petricode/petricode.json\`

### Multi-server vLLM Example

\`\`\`json
{
  "model": "qwen-coder/Qwen/Qwen2.5-Coder-32B-Instruct",
  "providers": {
    "qwen-coder": {
      "name": "Qwen 2.5 Coder (vLLM)",
      "settings": {
        "baseURL": "https://qwen.example.internal/v1",
        "apiKey": "{env:QWEN_VLLM_API_KEY}"
      },
      "models": {
        "Qwen/Qwen2.5-Coder-32B-Instruct": {
          "name": "Qwen 2.5 Coder 32B"
        }
      }
    }
  }
}
\`\`\`

PetriCode ships with no built-in providers and performs no background model discovery. Only providers and models declared in \`petricode.json\` are registered, and each configured provider defaults to \`@opencode/ai/providers/openai-compatible\`.

## Skills & Plugins

- Skills are discovered from \`~/.config/petricode/skills/\` and \`.petricode/skills/\` (each containing \`SKILL.md\` or standalone \`.md\` files).
- Plugins are discovered from \`~/.config/petricode/plugins/\` and \`.petricode/plugins/\`, or listed under \`"plugins"\` in \`petricode.json\`.
- Custom themes are discovered from \`~/.config/petricode/themes/\` and \`.petricode/themes/\`.
`

export const OpencodeContent = PetriCodeContent
export const ReportContent = ""
export const OpencodeDescription =
  "Use this skill for questions about PetriCode configuration, multi-server vLLM setup, skills, plugins, themes, and CLI/TUI usage."

export const Plugin = define({
  id: "petricode.skill",
  effect: Effect.fn(function* () {
    const skills = yield* Skill.Service
    yield* skills.transform((editor) => {
      editor.add(
        Skill.Info.make({
          id: Skill.ID.make("petricode"),
          name: Skill.Name.make("PetriCode"),
          description: OpencodeDescription,
          path: AbsolutePath.make("skill://petricode/SKILL.md"),
          content: PetriCodeContent,
        }),
      )
    })
  }),
})
