"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Footer from "@/components/Footer"
import BottomNav from "@/components/BottomNav"
import {
  getStoredAddress,
  getCachedWallet,
  setCachedWallet,
} from "@/lib/storage"
import {
  displayHandle,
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
            <span className="idle-badge">Idle 90+ hari</span>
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

  const handle = account
    ? displayHandle({ basename: account.basename, address: account.address })
    : ""
  const tokens = wallet ? wallet.tokens || [] : []

  return (
    <div className="shell shell--with-nav">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__title">Dashboard</span>
        </div>
        {handle ? <span className="addr-chip">{handle}</span> : null}
      </header>

      <div className="page-body">
        {state === "loading" ? (
          <div className="state-wrap">
            <div className="spinner" />
            <span>Memuat portfolio…</span>
          </div>
        ) : null}

        {state === "error" ? (
          <div className="error-state">
            <p className="error-state__msg">
              Gagal mengambil data wallet, coba lagi.
            </p>
            <button
              className="btn-retry"
              onClick={() => account && loadWallet(account)}
            >
              Coba lagi
            </button>
          </div>
        ) : null}

        {state === "ready" ? (
          <div className="page-pad">
            <div className="total-card">
              <p className="total-card__label">Total nilai portfolio</p>
              <div className="total-card__value">
                {formatUsd(wallet.totalValueUsd)}
              </div>
              <div className="total-card__addr">
                {shortenAddress(wallet.address)}
              </div>
            </div>

            <div className="section-label">Token kamu</div>

            {tokens.length === 0 ? (
              <div className="empty-state">
                Wallet ini belum punya token apapun di Base. Kalau kamu baru
                mulai, cek tab Ecosystem untuk cara beli crypto pertama kamu.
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
