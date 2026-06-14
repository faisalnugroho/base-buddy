"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import Mascot from "@/components/Mascot"
import Footer from "@/components/Footer"
import BottomNav from "@/components/BottomNav"
import RichText from "@/components/RichText"
import {
  getStoredAddress,
  getCachedWallet,
  setCachedWallet,
} from "@/lib/storage"
import { displayHandle, formatUsd } from "@/lib/format"

// Build the automatic opening summary (Indonesian) with chip markup.
function buildSummary(wallet) {
  const handle = displayHandle({
    basename: wallet.basename,
    address: wallet.address,
  })
  const tokens = wallet.tokens || []
  const n = tokens.length
  const total = formatUsd(wallet.totalValueUsd)

  if (n === 0) {
    return `Halo! Aku udah cek wallet ${handle} 👋 Sepertinya wallet ini belum punya token aktif di Base. Kalau kamu baru mulai, cek tab Ecosystem buat tahu cara beli crypto pertama kamu. Mau aku bantu jelasin?`
  }

  const top = [...tokens].sort(
    (a, b) => (b.valueUsd || 0) - (a.valueUsd || 0)
  )[0]
  const note = top
    ? `Komposisi terbesar kamu ada di [[chip]${top.symbol}[/chip]]`
    : ""
  return `Halo! Aku udah cek wallet ${handle} 👋 Kamu punya [[chip]${n} token[/chip]] aktif, total sekitar [[chip]${total}[/chip]]. ${note}. Mau aku jelasin satu-satu?`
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
        "Base Buddy sedang tidak bisa membalas, coba lagi sebentar."
      setMessages((prev) => [...prev, { role: "buddy", text: reply }])
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "buddy",
          text: "Base Buddy sedang tidak bisa membalas, coba lagi sebentar.",
        },
      ])
    } finally {
      setSending(false)
    }
  }

  const handle = account
    ? displayHandle({ basename: account.basename, address: account.address })
    : ""

  return (
    <div className="shell shell--with-nav">
      <header className="topbar">
        <div className="topbar__brand">
          <Mascot size={26} />
          <span className="topbar__title">Base Buddy</span>
        </div>
        {handle ? <span className="addr-chip">{handle}</span> : null}
      </header>

      <div className="chat">
        <div className="chat__scroll" ref={scrollRef}>
          {walletState === "loading" ? (
            <div className="state-wrap">
              <div className="spinner" />
              <span>Lagi ngecek wallet kamu…</span>
            </div>
          ) : null}

          {walletState === "error" ? (
            <div className="error-state">
              <Mascot size={48} />
              <p className="error-state__msg">
                Aduh, aku gagal ngambil data wallet kamu. Coba lagi ya.
              </p>
              <button
                className="btn-retry"
                onClick={() => account && loadWallet(account)}
              >
                Coba lagi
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
            placeholder="Tanya apa aja soal wallet & Base…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={walletState !== "ready"}
            aria-label="Tulis pesan"
          />
          <button
            className="send-btn"
            type="submit"
            disabled={sending || walletState !== "ready" || !input.trim()}
            aria-label="Kirim"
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
