"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import {
  getStoredAddress,
  clearStoredAddress,
  clearCachedWallet,
} from "@/lib/storage"
import { displayHandle } from "@/lib/format"

function LogoutIcon() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="M16 17l5-5-5-5" />
      <path d="M21 12H9" />
    </svg>
  )
}

// Shows the active wallet handle plus a button to log out and switch to a
// different wallet address or Basename. Self-contained: reads the stored
// account itself so it can be dropped into any page topbar.
export default function AccountMenu() {
  const router = useRouter()
  const [handle, setHandle] = useState("")

  useEffect(() => {
    const stored = getStoredAddress()
    if (stored) {
      setHandle(
        displayHandle({ basename: stored.basename, address: stored.address })
      )
    }
  }, [])

  function handleSwitch() {
    clearStoredAddress()
    clearCachedWallet()
    router.replace("/")
  }

  return (
    <div className="account-menu">
      {handle ? <span className="addr-chip">{handle}</span> : null}
      <button
        type="button"
        className="switch-btn"
        onClick={handleSwitch}
        aria-label="Log out and use a different wallet"
        title="Switch wallet"
      >
        <LogoutIcon />
        <span className="switch-btn__label">Switch</span>
      </button>
    </div>
  )
}
