// Renders chat text, converting backend chip markup into styled pill chips:
//   [[chip]50 USDC[/chip]]   -> default (blue) chip
//   [[idle]120 AERO[/idle]]  -> idle (amber) chip
// Everything else is rendered as plain text (newlines preserved).
import { Fragment } from "react"

const CHIP_RE = /\[\[(chip|idle)\]([\s\S]*?)\[\/\1\]\]/g
const WRAP_STYLE = { whiteSpace: "pre-wrap" }

export default function RichText({ text }) {
  const value = typeof text === "string" ? text : ""
  const nodes = []
  let lastIndex = 0
  let key = 0
  let match

  CHIP_RE.lastIndex = 0
  while ((match = CHIP_RE.exec(value)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        <Fragment key={key++}>{value.slice(lastIndex, match.index)}</Fragment>
      )
    }
    const variant = match[1]
    nodes.push(
      <span
        key={key++}
        className={variant === "idle" ? "chip chip--idle" : "chip"}
      >
        {match[2]}
      </span>
    )
    lastIndex = CHIP_RE.lastIndex
  }
  if (lastIndex < value.length) {
    nodes.push(<Fragment key={key++}>{value.slice(lastIndex)}</Fragment>)
  }

  return <span style={WRAP_STYLE}>{nodes}</span>
}
