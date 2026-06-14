"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import BottomNav from "@/components/BottomNav"
import Footer from "@/components/Footer"
import AccountMenu from "@/components/AccountMenu"
import { getStoredAddress } from "@/lib/storage"
import ecosystem from "@/data/ecosystem.json"

// Stable order for the categories.
const CATEGORY_ORDER = [
  "bridge",
  "swap",
  "lending",
  "nft",
  "onramp",
  "wallet",
  "social",
  "perps",
  "identity",
]

function ArrowIcon() {
  return (
    <svg
      className="eco-arrow"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M7 17 17 7" />
      <path d="M8 7h9v9" />
    </svg>
  )
}

export default function EcosystemPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const stored = getStoredAddress()
    if (!stored) {
      router.replace("/")
    } else {
      setReady(true)
    }
  }, [router])

  if (!ready) {
    return (
      <div className="shell">
        <div className="state-wrap">
          <div className="spinner" />
        </div>
      </div>
    )
  }

  const categories = CATEGORY_ORDER.filter((key) => ecosystem[key]).map(
    (key) => ({ key, ...ecosystem[key] })
  )

  return (
    <div className="shell shell--with-nav">
      <header className="topbar">
        <div className="topbar__brand">
          <span className="topbar__title">Base Ecosystem</span>
        </div>
        <AccountMenu />
      </header>

      <div className="page-body">
        <div className="page-pad">
          {categories.map((cat) => (
            <section key={cat.key} className="cat-card">
              <div className="cat-label">{cat.label}</div>
              {cat.disclaimer ? (
                <div className="disclaimer-box" role="note">
                  ⚠️ {cat.disclaimer}
                </div>
              ) : null}
              <div className="eco-items">
                {cat.items.map((item) => (
                  <a
                    key={item.name + item.url}
                    className="eco-item"
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <div className="eco-item__top">
                      <span className="eco-item__name">{item.name}</span>
                      <ArrowIcon />
                    </div>
                    <div className="eco-item__desc">{item.desc}</div>
                  </a>
                ))}
              </div>
            </section>
          ))}
        </div>
        <Footer />
      </div>

      <BottomNav />
    </div>
  )
}
