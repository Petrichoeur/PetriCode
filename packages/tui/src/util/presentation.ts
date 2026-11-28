import { logo } from "../logo"

const reset = "\x1b[0m"
const bold = "\x1b[1m"
const dim = "\x1b[38;2;124;133;148m"
const petriFg = "\x1b[1;38;2;232;236;242m"
const petriShadow = "\x1b[38;2;92;101;117m"
const codeFg = "\x1b[1;38;2;91;155;248m"
const codeShadow = "\x1b[38;2;46;82;138m"

function wordmark(pad = "") {
  const draw = (line: string, fg: string, shadow: string) =>
    [...line]
      .map((char) => {
        if (char === " ") return " "
        if (char === "█") return `${fg}${char}${reset}`
        return `${shadow}${char}${reset}`
      })
      .join("")

  return logo.left.map((line, index) => {
    const left = draw(line, petriFg, petriShadow)
    const right = draw(logo.right[index] ?? "", codeFg, codeShadow)
    return `${pad}${left} ${right}`
  })
}

export type SessionEpilogue = { readonly title: string; readonly sessionID?: string }

// Printed after the TUI closes.
export function epilogue(input: { readonly session?: SessionEpilogue; readonly updatedVersion?: string }) {
  if (!input.session && !input.updatedVersion) return
  const row = (label: string, value: string) => `  ${dim}${label.padEnd(10, " ")}${reset}${bold}${value}${reset}`
  return [
    ...wordmark("  "),
    "",
    ...(input.updatedVersion
      ? [`  ${dim}Lancez ${reset}${bold}petricode${reset}${dim} pour utiliser ${reset}${bold}${input.updatedVersion}${reset}`, ""]
      : []),
    ...(input.session
      ? [row("Session", input.session.title), row("Reprendre", `petricode -s ${input.session.sessionID}`), ""]
      : []),
  ].join("\n")
}
