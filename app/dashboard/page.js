"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Footer from "@/components/Footer"
import BottomNav from "@/components/BottomNav"
import AccountMenu from "@/components/AccountMenu"
import {
  getStoredAddress,
  getCachedWallet,
  setCachedWallet,
} from "@/lib/storage"
import {
  shortenAddress,
  formatUsd,
  formatAmount,
  colorForSymbol,
} from "@/lib/format"

function TokenRow({ token }) {
  const iconStyle = { background: colorForSymbol(token.symbol) }
  const letter = (token.symbol || "?").charAt(0)
  return (
    <div className="token-row">
      <span className="token-icon" style={iconStyle} aria-hidden="true">
        {letter}
      </span>
      <div className="token-main">
        <div className="token-name">
          <span>{token.symbol}</span>
          {token.idle ? (
            <span className="idle-badge">Idle 90+ days</span>
          ) : null}
        </div>
        <div className="token-fullname">{token.name}</div>
      </div>
      <div className="token-right">
        <div className="token-amount">{formatAmount(token.balance)}</div>
        <div className="token-value">{formatUsd(token.valueUsd)}</div>
      </div>
    </div>
  )
}

export default function DashboardPage() {
  const router = useRouter()
  const [account, setAccount] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [state, setState] = useState("loading") // loading | ready | error

  useEffect(() => {
    const stored = getStoredAddress()
    if (!stored) {
      router.replace("/")
      return
    }
    setAccount(stored)
  }, [router])

  async function loadWallet(acc) {
    setState("loading")
    const cached = getCachedWallet(acc.address)
    if (cached) {
      setWallet(cached)
      setState("ready")
      return
    }
    try {
      const res = await fetch("/api/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: acc.address }),
      })
      const data = await res.json()
      if (!res.ok) {
        setState("error")
        return
      }
      const merged = { ...data, basename: data.basename || acc.basename || null }
      setWallet(merged)
      setCachedWallet(merged)
      setState("ready")
    } catch (err) {
      setState("error")
    }
  }

  useEffect(() => {
    if (account) loadWallet(account)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account])

  const tokens = wallet ? wallet.tokens || [] : []

  return (
    <div className="shell shell--with-nav">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__title">Dashboard</span>
        </div>
        <AccountMenu />
      </header>

      <div className="page-body">
        {state === "loading" ? (
          <div className="state-wrap">
            <div className="spinner" />
            <span>Loading portfolio…</span>
          </div>
        ) : null}

        {state === "error" ? (
          <div className="error-state">
            <p className="error-state__msg">
              Couldn't load wallet data. Please try again.
            </p>
            <button
              className="btn-retry"
              onClick={() => account && loadWallet(account)}
            >
              Try again
            </button>
          </div>
        ) : null}

        {state === "ready" ? (
          <div className="page-pad">
            <div className="total-card">
              <p className="total-card__label">Total portfolio value</p>
              <div className="total-card__value">
                {formatUsd(wallet.totalValueUsd)}
              </div>
              <div className="total-card__addr">
                {shortenAddress(wallet.address)}
              </div>
            </div>

            <div className="section-label">Your tokens</div>

            {tokens.length === 0 ? (
              <div className="empty-state">
                This wallet doesn't have any tokens on Base yet. If you're just
                getting started, check the Ecosystem tab to learn how to buy
                your first crypto.
              </div>
            ) : (
              <div className="token-list">
                {tokens.map((token, i) => (
                  <TokenRow key={(token.symbol || "t") + i} token={token} />
                ))}
              </div>
            )}
          </div>
        ) : null}

        <Footer />
      </div>

      <BottomNav />
    </div>
  )
}
