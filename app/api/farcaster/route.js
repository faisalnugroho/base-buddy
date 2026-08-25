import { NextResponse } from "next/server"
import { isEthAddress, isBasename, displayHandle } from "@/lib/format"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// /api/farcaster — resolve a wallet address to its Farcaster profile using
// the public Neynar API (read-only). Returns username, display name, pfp,
// follower counts and recent casts. Falls back gracefully when unconfigured.
// Env: NEYNAR_API_KEY (optional; feature degrades to null profile).
// ---------------------------------------------------------------------------

const NEYNAR_BASE = "https://api.neynar.com/v2/farcaster"

export async function POST(request) {
  let body
  try {
    body = await request.json()
  } catch (e) {
    return NextResponse.json({ error: "Invalid input." }, { status: 400 })
  }

  const rawAddress = (body && body.address ? String(body.address) : "").trim()
  if (!isEthAddress(rawAddress)) {
    return NextResponse.json({ error: "Invalid address." }, { status: 400 })
  }

  const key = process.env.NEYNAR_API_KEY
  if (!key) {
    return NextResponse.json({ profile: null, configured: false })
  }

  try {
    const res = await fetch(
      NEYNAR_BASE + "/user/by_verification?address=" + rawAddress.toLowerCase(),
      { headers: { accept: "application/json", api_key: key } }
    )
    if (res.status === 404) {
      return NextResponse.json({ profile: null, configured: true })
    }
    if (!res.ok) throw new Error("neynar-" + res.status)
    const json = await res.json()
    const u = json.user || json.result && json.result.user
    if (!u) return NextResponse.json({ profile: null, configured: true })

    let casts = []
    try {
      const cRes = await fetch(
        NEYNAR_BASE + "/farcaster/casts?fid=" + u.fid + "&limit=3",
        { headers: { accept: "application/json", api_key: key } }
      )
      if (cRes.ok) {
        const cJson = await cRes.json()
        casts = (cJson.casts || []).map((c) => ({
          text: (c.text || "").slice(0, 140),
          likes: (c.reactions && c.reactions.likes_count) || 0,
          recasts: (c.reactions && c.reactions.recasts_count) || 0,
        }))
      }
    } catch (e) {}

    return NextResponse.json({
      configured: true,
      profile: {
        fid: u.fid,
        username: u.username,
        displayName: u.display_name,
        pfpUrl: u.pfp_url,
        followers: u.follower_count,
        following: u.following_count,
        bio: (u.profile && u.profile.bio && u.profile.bio.text) || "",
        custodyOrVerified:
          u.username && isBasename(u.username + ".base.eth")
            ? displayHandle({ basename: u.username + ".base.eth" })
            : null,
        casts,
      },
    })
  } catch (e) {
    return NextResponse.json(
      { profile: null, configured: true, error: "Farcaster lookup failed." },
      { status: 200 }
    )
  }
}
