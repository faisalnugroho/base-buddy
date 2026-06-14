"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import Mascot from "@/components/Mascot"
import Footer from "@/components/Footer"
import { isEthAddress, isBasename } from "@/lib/format"
import { getStoredAddress, setStoredAddress } from "@/lib/storage"

const INVALID_MSG = "Invalid address or Basename format. Please try again."

export default function LandingPage() {
  const router = useRouter()
  const [value, setValue] = useState("")
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(false)
  const [ready, setReady] = useState(false)

  // If an address already exists, skip the form and go straight to /home.
  useEffect(() => {
    const stored = getStoredAddress()
    if (stored) {
      router.replace("/home")
    } else {
      setReady(true)
    }
  }, [router])

  async function handleSubmit(e) {
    e.preventDefault()
    setError("")
    const input = value.trim()
    if (!input) {
      setError(INVALID_MSG)
      return
    }

    // Direct Ethereum address.
    if (isEthAddress(input)) {
      setStoredAddress({ address: input, basename: null })
      router.push("/home")
      return
    }

    // Basename -> resolve via API.
    if (isBasename(input)) {
      setLoading(true)
      try {
        const res = await fetch("/api/resolve", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ input }),
        })
        const data = await res.json()
        if (!res.ok || !data.address) {
          setError(
            data.error || "Basename not found. Please try again."
          )
          setLoading(false)
          return
        }
        setStoredAddress({
          address: data.address,
          basename: data.basename || input,
        })
        router.push("/home")
      } catch (err) {
        setError("Couldn't reach the Base network. Please try again.")
        setLoading(false)
      }
      return
    }

    // Neither format matched.
    setError(INVALID_MSG)
  }

  if (!ready) {
    return (
      <main className="landing">
        <div className="spinner" />
      </main>
    )
  }

  return (
    <main className="landing">
      <div className="landing__inner">
        <Mascot size={96} animate />
        <h1 className="landing__title">
          Base <span className="accent">Buddy</span>
        </h1>
        <p className="landing__tagline">
          A friendly buddy that helps you understand what's in your wallet on
          Base — no jargon, no wallet connect.
        </p>
        <form className="landing__form" onSubmit={handleSubmit} noValidate>
          <input
            className="text-input"
            type="text"
            inputMode="text"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="Enter an address or Basename, e.g. isal.base.eth"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Address or Basename"
            aria-invalid={error ? "true" : "false"}
          />
          {error ? <p className="input-error">{error}</p> : null}
          <button className="btn-primary" type="submit" disabled={loading}>
            {loading ? "Searching…" : "View my wallet"}
          </button>
        </form>
        <p className="landing__footnote">
          Read-only. We never ask for your private key or seed phrase.
        </p>
      </div>
      <Footer />
    </main>
  )
}
