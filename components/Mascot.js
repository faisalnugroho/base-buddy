// Buddy mascot — organic blob with two eyes and a curved smile.
// Sizes scale relative to the `size` prop. Animation is opt-in and is also
// disabled automatically for users with prefers-reduced-motion (see globals.css).
export default function Mascot({ size = 96, animate = false, className = "" }) {
  const eye = Math.max(4, Math.round(size * 0.1))
  const eyeTop = Math.round(size * 0.36)
  const eyeOffset = Math.round(size * 0.16)
  const smileW = Math.round(size * 0.34)
  const smileH = Math.round(size * 0.16)
  const smileTop = Math.round(size * 0.5)

  const wrapperStyle = { width: size, height: size }
  const eyeLeftStyle = {
    width: eye,
    height: eye,
    top: eyeTop,
    left: `calc(50% - ${eyeOffset}px - ${eye / 2}px)`,
  }
  const eyeRightStyle = {
    width: eye,
    height: eye,
    top: eyeTop,
    left: `calc(50% + ${eyeOffset}px - ${eye / 2}px)`,
  }
  const smileStyle = { width: smileW, height: smileH, top: smileTop }

  return (
    <div
      className={`buddy ${animate ? "buddy--bob" : ""} ${className}`.trim()}
      style={wrapperStyle}
      role="img"
      aria-label="Buddy mascot"
    >
      <span className="buddy__eye" style={eyeLeftStyle} />
      <span className="buddy__eye" style={eyeRightStyle} />
      <span className="buddy__smile" style={smileStyle} />
    </div>
  )
}
