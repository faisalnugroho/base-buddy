"use client"

// localStorage / sessionStorage helpers with safe fallbacks.
// All access is wrapped so a disabled / unavailable Storage never crashes.

export const ADDRESS_KEY = "baseBuddyAddress"
export const WALLET_CACHE_KEY = "baseBuddyWallet"

function safeLocal() {
  try {
    if (typeof window === "undefined") return null
    return window.localStorage
  } catch (e) {
    return null
  }
}

function safeSession() {
  try {
    if (typeof window === "undefined") return null
    return window.sessionStorage
  } catch (e) {
    return null
  }
}

// Returns { address, basename } or null.
export function getStoredAddress() {
  const ls = safeLocal()
  if (!ls) return null
  try {
    const raw = ls.getItem(ADDRESS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed.address === "string" && parsed.address) {
      return { address: parsed.address, basename: parsed.basename || null }
    }
    return null
  } catch (e) {
    return null
  }
}

export function setStoredAddress({ address, basename }) {
  const ls = safeLocal()
  if (!ls) return false
  try {
    ls.setItem(ADDRESS_KEY, JSON.stringify({ address, basename: basename || null }))
    return true
  } catch (e) {
    return false
  }
}

export function clearStoredAddress() {
  const ls = safeLocal()
  if (!ls) return
  try {
    ls.removeItem(ADDRESS_KEY)
  } catch (e) {}
}

// Clears the cached wallet so a fresh /api/wallet fetch happens next time.
export function clearCachedWallet() {
  const ss = safeSession()
  if (!ss) return
  try {
    ss.removeItem(WALLET_CACHE_KEY)
  } catch (e) {}
}

// Session-scoped wallet cache (per address) so we fetch /api/wallet once.
export function getCachedWallet(address) {
  const ss = safeSession()
  if (!ss) return null
  try {
    const raw = ss.getItem(WALLET_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && parsed.address && address && parsed.address.toLowerCase() === address.toLowerCase()) {
      return parsed
    }
    return null
  } catch (e) {
    return null
  }
}

export function setCachedWallet(data) {
  const ss = safeSession()
  if (!ss || !data) return
  try {
    ss.setItem(WALLET_CACHE_KEY, JSON.stringify(data))
  } catch (e) {}
}
