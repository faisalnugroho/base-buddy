import { NextResponse } from "next/server"
import { getAddress } from "viem"
import { isEthAddress } from "@/lib/format"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// /api/activity — on-chain transaction feed + activity insights for an
// address on Base mainnet, via Alchemy alchemy_getAssetTransfers.
// Returns a unified feed (native ETH transfers + ERC-20 transfers), plus
// computed insights: active days, top counterparties, send/receive counts,
// first-seen date, and a simple "activity score".
// ---------------------------------------------------------------------------

const MAX_TXS = 50
const LOOKBACK_DAYS = 90
const BASE_BLOCK_TIME_SEC = 2

function alchemyRpcUrl() {
  const key = process.env.ALCHEMY_API_KEY
  if (!key) return null
  return "https://base-mainnet.g.alchemy.com/v2/" + key
}

async function rpc(method, params) {
  const url = alchemyRpcUrl()
  if (!url) throw new Error("missing-alchemy-key")
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method, params }),
  })
  if (!res.ok) throw new Error("rpc-" + res.status)
  const json = await res.json()
  if (json.error) throw new Error(json.error.message || "rpc-error")
  return json.result
}

async function getTransfers(params) {
  try {
    const r = await rpc("alchemy_getAssetTransfers", [
      {
        fromBlock: "0x0",
        toBlock: "latest",
        maxCount: "0x" + MAX_TXS.toString(16),
        excludeZeroValue: false,
        order: "desc",
        ...params,
      },
    ])
    return (r && r.transfers) || []
  } catch (e) {
    return []
  }
}

// Best-effort token metadata lookup for ERC-20 entries missing a symbol.
const metaCache = new Map()
async function tokenSymbol(contract) {
  if (!contract) return null
  const key = contract.toLowerCase()
  if (metaCache.has(key)) return metaCache.get(key)
  let sym = null
  try {
    const m = await rpc("alchemy_getTokenMetadata", [contract])
    sym = (m && m.symbol) || null
  } catch (e) {}
  metaCache.set(key, sym)
  return sym
}

function buildInsights(transfers, address, latestBlock) {
  const lower = address.toLowerCase()
  const days = new Set()
  const counterparties = new Map() // addr -> count
  let sent = 0
  let received = 0

  for (const t of transfers) {
    if (t.blockNum) {
      const block = parseInt(t.blockNum, 16)
      const ageSec = Math.max(0, (latestBlock - block) * BASE_BLOCK_TIME_SEC)
      const d = new Date(Date.now() - ageSec * 1000)
      days.add(d.toISOString().slice(0, 10))
    }
    const isFrom = t.from && t.from.toLowerCase() === lower
    if (isFrom) sent += 1
    else received += 1
    const other = isFrom ? t.to : t.from
    if (other) {
      const k = other.toLowerCase()
      counterparties.set(k, (counterparties.get(k) || 0) + 1)
    }
  }

  const topCounterparties = [...counterparties.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([addr, count]) => ({ address: addr, count }))

  // Simple activity score: recency-weighted tx count, capped 0-100.
  const score = Math.min(100, transfers.length * 4 + days.size * 6)

  // First-seen: oldest transfer in our feed (approximation).
  let firstSeenBlock = null
  for (const t of transfers) {
    if (t.blockNum) {
      const b = parseInt(t.blockNum, 16)
      if (firstSeenBlock === null || b < firstSeenBlock) firstSeenBlock = b
    }
  }

  return {
    totalTransfers: transfers.length,
    sent,
    received,
    activeDays: days.size,
    topCounterparties,
    activityScore: score,
    firstSeenBlockHex: firstSeenBlock !== null ? "0x" + firstSeenBlock.toString(16) : null,
  }
}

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
  const address = getAddress(rawAddress)

  if (!process.env.ALCHEMY_API_KEY) {
    return NextResponse.json(
      { error: "Couldn't load activity data. Please try again." },
      { status: 503 }
    )
  }

  try {
    const [sentOut, receivedIn, internalIn, latestBlockHex] = await Promise.all([
      getTransfers({ category: ["external", "erc20"], fromAddress: address }),
      getTransfers({ category: ["external", "erc20"], toAddress: address }),
      getTransfers({ category: ["internal"], toAddress: address }),
      rpc("eth_blockNumber", []).catch(() => "0x0"),
    ])

    const latestBlock = parseInt(latestBlockHex, 16)

    // Merge + dedupe by hash/block/logIndex, newest first.
    const seen = new Set()
    const merged = []
    for (const t of [...sentOut, ...receivedIn, ...internalIn]) {
      const key =
        (t.hash || "") + ":" + (t.blockNum || "") + ":" + (t.uniqueId || "")
      if (seen.has(key)) continue
      seen.add(key)
      merged.push(t)
    }
    merged.sort(
      (a, b) => parseInt(b.blockNum || "0x0", 16) - parseInt(a.blockNum || "0x0", 16)
    )
    const feed = merged.slice(0, MAX_TXS)

    // Resolve missing ERC-20 symbols (cap to keep latency low).
    const needSym = feed.filter((t) => t.category === "erc20" && !t.asset).slice(0, 15)
    await Promise.all(needSym.map(async (t) => {
      const sym = await tokenSymbol(t.rawContract && t.rawContract.address)
      if (sym) t.asset = sym
    }))

    const insights = buildInsights(feed, address, latestBlock)

    return NextResponse.json({
      address,
      insights,
      transactions: feed.map((t) => ({
        hash: t.hash,
        blockNum: t.blockNum,
        timestamp: null, // resolved client-side estimate or omitted
        category: t.category,
        asset: t.asset || "ETH",
        direction:
          t.from && t.from.toLowerCase() === address.toLowerCase() ? "out" : "in",
        counterparty:
          t.from && t.from.toLowerCase() === address.toLowerCase() ? t.to : t.from,
        value: t.value ?? null,
        decimals: (t.rawContract && t.rawContract.decimals) != null
          ? Number(t.rawContract.decimals)
          : null,
      })),
    })
  } catch (e) {
    return NextResponse.json(
      { error: "Couldn't load activity data. Please try again." },
      { status: 500 }
    )
  }
}
