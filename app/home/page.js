"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Mascot from "@/components/Mascot"
import Footer from "@/components/Footer"
import BottomNav from "@/components/BottomNav"
import AccountMenu from "@/components/AccountMenu"
import RichText from "@/components/RichText"
import {
  getStoredAddress,
  getCachedWallet,
  setCachedWallet,
} from "@/lib/storage"
import { displayHandle, formatUsd } from "@/lib/format"

// Build the automatic opening summary (English) with chip markup.
function buildSummary(wallet) {
  const handle = displayHandle({
    basename: wallet.basename,
    address: wallet.address,
  })
  const tokens = wallet.tokens || []
  const n = tokens.length
  const total = formatUsd(wallet.totalValueUsd)

  if (n === 0) {
    return `Hi! I just checked the wallet ${handle} 👋 It looks like this wallet doesn't have any active tokens on Base yet. If you're just getting started, check the Ecosystem tab to learn how to buy your first crypto. Want me to help explain?`
  }

  const top = [...tokens].sort(
    (a, b) => (b.valueUsd || 0) - (a.valueUsd || 0)
  )[0]
  const note = top
    ? `Your biggest holding is in [[chip]${top.symbol}[/chip]]`
    : ""
  return `Hi! I just checked the wallet ${handle} 👋 You have [[chip]${n} tokens[/chip]] active, worth about [[chip]${total}[/chip]] in total. ${note}. Want me to break it down one by one?`
}

// Trim wallet data to a compact context for the chat API.
function compactWallet(wallet) {
  return {
    address: wallet.address,
    basename: wallet.basename || null,
    totalValueUsd: wallet.totalValueUsd,
    tokens: (wallet.tokens || []).map((t) => ({
      symbol: t.symbol,
      name: t.name,
      balance: t.balance,
      valueUsd: t.valueUsd,
      idle: !!t.idle,
    })),
  }
}

function SendIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12h14" />
      <path d="M13 6l6 6-6 6" />
    </svg>
  )
}

export default function HomePage() {
  const router = useRouter()
  const [account, setAccount] = useState(null)
  const [wallet, setWallet] = useState(null)
  const [walletState, setWalletState] = useState("loading") // loading | ready | error
  const [messages, setMessages] = useState([]) // { role: 'buddy'|'user', text }
  const [input, setInput] = useState("")
  const [sending, setSending] = useState(false)
  const scrollRef = useRef(null)

  // Guard: require a stored address.
  useEffect(() => {
    const stored = getStoredAddress()
    if (!stored) {
      router.replace("/")
      return
    }
    setAccount(stored)
  }, [router])

  // Fetch wallet once per session (uses sessionStorage cache).
  async function loadWallet(acc) {
    setWalletState("loading")
    const cached = getCachedWallet(acc.address)
    if (cached) {
      setWallet(cached)
      setWalletState("ready")
      setMessages([{ role: "buddy", text: buildSummary(cached) }])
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
        setWalletState("error")
        return
      }
      // Preserve the basename the user entered, if any.
      const merged = { ...data, basename: data.basename || acc.basename || null }
      setWallet(merged)
      setCachedWallet(merged)
      setWalletState("ready")
      setMessages([{ role: "buddy", text: buildSummary(merged) }])
    } catch (err) {
      setWalletState("error")
    }
  }

  useEffect(() => {
    if (account) loadWallet(account)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account])

  // Auto-scroll to newest message.
  useEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages, sending])

  async function handleSend(e) {
    e.preventDefault()
    const text = input.trim()
    if (!text || sending || walletState !== "ready") return

    const nextMessages = [...messages, { role: "user", text }]
    setMessages(nextMessages)
    setInput("")
    setSending(true)

    // Last 3-5 messages of history for context.
    const history = nextMessages.slice(-5).map((m) => ({
      role: m.role === "user" ? "user" : "assistant",
      content: m.text,
    }))

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          walletContext: compactWallet(wallet),
          history,
        }),
      })
      const data = await res.json()
      const reply =
        data.reply ||
        data.error ||
        "Base Buddy can't reply right now. Please try again in a moment."
      setMessages((prev) => [...prev, { role: "buddy", text: reply }])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "buddy",
          text: "Base Buddy can't reply right now. Please try again in a moment.",
        },
      ])
    } finally {
      setSending(false)
    }
  }

  return (
    <div className="shell shell--with-nav">
      <header className="topbar">
        <div className="topbar__brand">
          <Mascot size={26} />
          <span className="topbar__title">Base Buddy</span>
        </div>
        <AccountMenu />
      </header>

      <div className="chat">
        <div className="chat__scroll" ref={scrollRef}>
          {walletState === "loading" ? (
            <div className="state-wrap">
              <div className="spinner" />
              <span>Checking your wallet…</span>
            </div>
          ) : null}

          {walletState === "error" ? (
            <div className="error-state">
              <Mascot size={48} />
              <p className="error-state__msg">
                Oops, I couldn't load your wallet data. Please try again.
              </p>
              <button
                className="btn-retry"
                onClick={() => account && loadWallet(account)}
              >
                Try again
              </button>
            </div>
          ) : null}

          {walletState === "ready"
            ? messages.map((m, i) =>
                m.role === "buddy" ? (
                  <div key={i} className="msg-row msg-row--buddy">
                    <Mascot size={26} />
                    <div className="bubble bubble--buddy">
                      <RichText text={m.text} />
                    </div>
                  </div>
                ) : (
                  <div key={i} className="msg-row msg-row--user">
                    <div className="bubble bubble--user">
                      <RichText text={m.text} />
                    </div>
                  </div>
                )
              )
            : null}

          {sending ? (
            <div className="msg-row msg-row--buddy">
              <Mascot size={26} />
              <div className="bubble bubble--buddy">
                <span className="typing">
                  <span />
                  <span />
                  <span />
                </span>
              </div>
            </div>
          ) : null}
        </div>

        <form className="chat__inputbar" onSubmit={handleSend}>
          <input
            className="chat__input"
            type="text"
            placeholder="Ask anything about your wallet & Base…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={walletState !== "ready"}
            aria-label="Type a message"
          />
          <button
            className="send-btn"
            type="submit"
            disabled={sending || walletState !== "ready" || !input.trim()}
            aria-label="Send"
          >
            <SendIcon />
          </button>
        </form>
      </div>

      <Footer />
      <BottomNav />
    </div>
  )
}
