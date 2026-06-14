// Shared formatting + validation helpers (safe for client and server).

export function isEthAddress(value) {
  return /^0x[a-fA-F0-9]{40}$/.test((value || "").trim())
}

// Base name pattern: ends with .base.eth (allow sub-labels too).
export function isBasename(value) {
  return /^[a-z0-9-]+(\.[a-z0-9-]+)*\.base\.eth$/i.test((value || "").trim())
}

export function shortenAddress(addr) {
  if (!addr) return ""
  if (addr.length <= 12) return addr
  return `${addr.slice(0, 6)}\u2026${addr.slice(-4)}`
}

// Friendly label: prefer basename, else shortened address.
export function displayHandle({ basename, address }) {
  if (basename) return basename
  return shortenAddress(address)
}

export function formatUsd(value) {
  const n = Number(value || 0)
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

// Compact token amount: trims long decimals without losing small balances.
export function formatAmount(value) {
  const n = Number(value || 0)
  if (!isFinite(n)) return String(value)
  if (n === 0) return "0"
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 })
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 })
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 })
}

// Deterministic color for a token icon based on its symbol.
export function colorForSymbol(symbol) {
  const palette = [
    "#0052FF",
    "#00C896",
    "#FFB648",
    "#7A5CFF",
    "#FF5C5C",
    "#1FB6FF",
    "#E8590C",
    "#12B886",
  ]
  const s = (symbol || "?").toUpperCase()
  let hash = 0
  for (let i = 0; i < s.length; i++) {
    hash = (hash * 31 + s.charCodeAt(i)) >>> 0
  }
  return palette[hash % palette.length]
}
