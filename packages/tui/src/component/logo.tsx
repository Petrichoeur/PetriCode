import { RGBA, TextAttributes } from "@opentui/core"
import { For, type JSX } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import { useTheme } from "../context/theme"
import { tint } from "../theme/color"
import { go, logo } from "../logo"

const SHADOW_CHARS = new Set(["╔", "╗", "╚", "╝", "═", "║"])

export function Logo() {
  const theme = useTheme()
  const dimensions = useTerminalDimensions()

  const renderLine = (line: string, fg: RGBA, bold: boolean): JSX.Element[] => {
    const shadow = tint(theme.background.base, fg, 0.45)
    const attrs = bold ? TextAttributes.BOLD : undefined
    const runs: Array<{ text: string; fg: RGBA; bold: boolean }> = []
    for (const char of line) {
      const isShadow = SHADOW_CHARS.has(char)
      const color = isShadow ? shadow : fg
      const isBold = !isShadow && bold
      const prev = runs[runs.length - 1]
      if (prev && prev.fg === color && prev.bold === isBold) {
        prev.text += char
        continue
      }
      runs.push({ text: char, fg: color, bold: isBold })
    }
    return runs.map((run) => (
      <text fg={run.fg} attributes={run.bold ? attrs : undefined} selectable={false}>
        {run.text}
      </text>
    ))
  }

  return (
    <box>
      {dimensions().height < 12 ? null : dimensions().width < 36 ? (
        <For each={go.left}>
          {(line, index) => (
            <box flexDirection="row">
              <box flexDirection="row">{renderLine(line, theme.brand.primary, true)}</box>
              <box flexDirection="row">{renderLine(go.right[index()] ?? "", theme.brand.secondary, true)}</box>
            </box>
          )}
        </For>
      ) : dimensions().width < 69 ? (
        <box flexDirection="column" alignItems="center">
          <For each={logo.left}>
            {(line) => <box flexDirection="row">{renderLine(line, theme.brand.primary, true)}</box>}
          </For>
          <For each={logo.right}>
            {(line) => <box flexDirection="row">{renderLine(line, theme.brand.secondary, true)}</box>}
          </For>
        </box>
      ) : (
        <For each={logo.left}>
          {(line, index) => (
            <box flexDirection="row" gap={1}>
              <box flexDirection="row">{renderLine(line, theme.brand.primary, true)}</box>
              <box flexDirection="row">{renderLine(logo.right[index()] ?? "", theme.brand.secondary, true)}</box>
            </box>
          )}
        </For>
      )}
    </box>
  )
}
