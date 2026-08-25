"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Footer from "@/components/Footer"
import BottomNav from "@/components/BottomNav"
import AccountMenu from "@/components/AccountMenu"
import Mascot from "@/components/Mascot"
import { getStoredAddress } from "@/lib/storage"
import { shortenAddress, formatAmount } from "@/lib/format"

// Estimate a tx timestamp from block number (Base ~2s blocks). Good enough
// for "x days ago" labels without extra RPC calls.
function timeAgo(blockHex, latestBlock) {
  const block = parseInt(blockHex || "0x0", 16)
  const ageSec = Math.max(0, (latestBlock - block) * 2)
  const mins = Math.floor(ageSec / 60)
  if (mins < 1) return "just now"
  if (mins < 60) return mins + "m ago"
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return hrs + "h ago"
  return Math.floor(hrs / 24) + "d ago"
}

function InsightCard({ label, value, sub }) {
  return (
    <div className="insight-card">
      <div className="insight-value">{value}</div>
      <div className="insight-label">{label}</div>
      {sub ? <div className="insight-sub">{sub}</div> : null}
    </div>
  )
}

export default function ActivityPage() {
  const router = useRouter()
  const [account, setAccount] = useState(null)
  const [data, setData] = useState(null)
  const [state, setState] = useState("loading") // loading | ready | error
  const [fc, setFc] = useState(null)

  useEffect(() => {
    const stored = getStoredAddress()
    if (!stored) {
      router.replace("/")
      return
    }
    setAccount(stored)
  }, [router])

  useEffect(() => {
    if (!account) return
    let cancelled = false
    async function load() {
      try {
        const res = await fetch("/api/activity", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ address: account }),
        })
        const json = await res.json()
        if (cancelled) return
        if (!res.ok) throw new Error(json.error || "failed")
        setData(json)
        setState("ready")
      } catch (e) {
        if (!cancelled) setState("error")
      }
    }
    load()
    // Farcaster lookup (non-blocking).
    fetch("/api/farcaster", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address: account }),
    })
      .then((r) => r.json())
      .then((j) => !cancelled && setFc(j.profile))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [account])

  const insights = data && data.insights
  const txs = (data && data.transactions) || []
  const latestBlock = txs.length ? parseInt(txs[0].blockNum || "0x0", 16) : 0

  return (
    <main className="page">
      <header className="topbar">
        <AccountMenu account={account} onChange={() => router.replace("/")} />
      </header>

      <section className="hero hero--compact">
        <Mascot size={56} />
        <h1 className="hero-title">Your Activity</h1>
        <p className="hero-sub">
          On-chain transactions & insights on Base — read-only, always.
        </p>
      </section>

      {state === "loading" ? (
        <p className="empty-state">Loading your on-chain activity…</p>
      ) : null}

      {state === "error" ? (
        <p className="empty-state">
          Couldn't load activity right now. Please try again.
        </p>
      ) : null}

      {state === "ready" ? (
        <>
          {fc ? (
            <div className="fc-card">
              {fc.pfpUrl ? (
                <img className="fc-pfp" src={fc.pfpUrl} alt="" width={44} height={44} />
              ) : null}
              <div className="fc-info">
                <div className="fc-name">
                  {fc.displayName || fc.username}{" "}
                  <span className="fc-username">@{fc.username}</span>
                </div>
                <div className="fc-meta">
                  {fc.followers} followers · FID {fc.fid}
                </div>
                {fc.bio ? <div className="fc-bio">{fc.bio.slice(0, 120)}</div> : null}
              </div>
            </div>
          ) : null}

          <div className="insights-grid">
            <InsightCard
              label="Activity Score"
              value={insights.activityScore}
              sub={`${insights.totalTransfers} transfers found`}
            />
            <InsightCard label="Sent" value={insights.sent} />
            <InsightCard label="Received" value={insights.received} />
            <InsightCard
              label="Active Days"
              value={insights.activeDays}
              sub="last ~90 days"
            />
          </div>

          {insights.topCounterparties &&
          insights.topCounterparties.length > 0 ? (
            <div className="counterparties">
              <h2 className="section-title">Top counterparties</h2>
              {insights.topCounterparties.map((c) => (
                <div key={c.address} className="cp-row">
                  <span className="mono">{shortenAddress(c.address)}</span>
                  <span className="cp-count">{c.count} tx</span>
                </div>
              ))}
            </div>
          ) : null}

          <div className="tx-feed">
            <h2 className="section-title">Recent transactions</h2>
            {txs.length === 0 ? (
              <p className="empty-state">
                No transfers found yet for this wallet on Base. Check the
                Ecosystem tab to make your first one!
              </p>
            ) : (
              txs.map((t, i) => (
                <a
                  key={(t.hash || "") + i}
                  className="tx-row"
                  href={
                    t.hash
                      ? "https://basescan.org/tx/" + t.hash
                      : "#"
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span
                    className={`tx-dir ${t.direction === "in" ? "tx-in" : "tx-out"}`}
                  >
                    {t.direction === "in" ? "↓ In" : "↑ Out"}
                  </span>
                  <div className="tx-main">
                    <div className="tx-line">
                      {t.value != null ? formatAmount(t.value) : "?"} {t.asset}
                      {t.counterparty
                        ? " · " + shortenAddress(t.counterparty)
                        : ""}
                    </div>
                    <div className="tx-time">
                      {t.category === "erc20"
                        ? "Token"
                        : t.category === "internal"
                          ? "Internal"
                          : "Transfer"}{" "}
                      · {timeAgo(t.blockNum, latestBlock)}
                    </div>
                  </div>
                </a>
              ))
            )}
          </div>
        </>
      ) : null}

      <Footer />
      <BottomNav />
    </main>
  )
}
