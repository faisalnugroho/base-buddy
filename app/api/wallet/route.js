import { NextResponse } from "next/server"
import { formatUnits, getAddress } from "viem"
import { isEthAddress } from "@/lib/format"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// Base mainnet ERC-20 data via Alchemy (read-only). This is the concrete
// "Base MCP / AgentKit" data source for this build: balances, metadata,
// USD prices, and best-effort idle detection through asset transfers.
//
// Required env: ALCHEMY_API_KEY (Base Mainnet app).
// Optional env: BASE_RPC_URL (used elsewhere for name resolution).

const IDLE_DAYS = 90
const BASE_BLOCK_TIME_SEC = 2 // Base ~2s blocks
const IDLE_LOOKBACK_BLOCKS = Math.floor(
  (IDLE_DAYS * 24 * 60 * 60) / BASE_BLOCK_TIME_SEC
)
const MAX_IDLE_TOKENS = 30 // cap idle checks to control request cost
const NATIVE_ETH = "NATIVE_ETH"

function alchemyRpcUrl() {
  const key = process.env.ALCHEMY_API_KEY
  if (!key) return null
  return "https://base-mainnet.g.alchemy.com/v2/" + key
}

function alchemyPricesBase() {
  const key = process.env.ALCHEMY_API_KEY
  return "https://api.g.alchemy.com/prices/v1/" + key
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

// Fetch USD prices for a set of token contract addresses (+ native ETH).
async function fetchPrices(addresses) {
  const key = process.env.ALCHEMY_API_KEY
  if (!key) return {}
  const out = {}
  const pricesBase = alchemyPricesBase()
  try {
    // Native ETH price by symbol.
    const symRes = await fetch(pricesBase + "/tokens/by-symbol?symbols=ETH")
    if (symRes.ok) {
      const symJson = await symRes.json()
      const eth = (symJson.data || []).find((d) => d.symbol === "ETH")
      const usd =
        eth && eth.prices ? eth.prices.find((p) => p.currency === "usd") : null
      if (usd) out[NATIVE_ETH] = Number(usd.value)
    }
  } catch (e) {}

  if (addresses.length) {
    try {
      const res = await fetch(pricesBase + "/tokens/by-address", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          addresses: addresses.map((a) => ({
            network: "base-mainnet",
            address: a,
          })),
        }),
      })
      if (res.ok) {
        const json = await res.json()
        for (const entry of json.data || []) {
          if (!entry.address || !entry.prices) continue
          const usd = entry.prices.find((p) => p.currency === "usd")
          if (usd) out[entry.address.toLowerCase()] = Number(usd.value)
        }
      }
    } catch (e) {}
  }
  return out
}

// Best-effort idle check: any erc20 transfer (in or out) within the window?
async function isTokenIdle(address, contract, fromBlockHex) {
  try {
    const common = {
      fromBlock: fromBlockHex,
      toBlock: "latest",
      contractAddresses: [contract],
      category: ["erc20"],
      maxCount: "0x1",
      excludeZeroValue: false,
    }
    const [sent, received] = await Promise.all([
      rpc("alchemy_getAssetTransfers", [{ ...common, fromAddress: address }]),
      rpc("alchemy_getAssetTransfers", [{ ...common, toAddress: address }]),
    ])
    const sentN = sent && sent.transfers ? sent.transfers.length : 0
    const recvN = received && received.transfers ? received.transfers.length : 0
    return sentN + recvN === 0
  } catch (e) {
    // Unknown -> omit idle flag.
    return undefined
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
      { error: "Couldn't load wallet data. Please try again." },
      { status: 503 }
    )
  }

  try {
    // 1) Native ETH balance + latest block (for idle window) + ERC-20 balances.
    const [ethBalHex, latestBlockHex, balancesResult] = await Promise.all([
      rpc("eth_getBalance", [address, "latest"]),
      rpc("eth_blockNumber", []),
      rpc("alchemy_getTokenBalances", [address, "erc20"]),
    ])

    const latestBlock = parseInt(latestBlockHex, 16)
    const fromBlock = Math.max(0, latestBlock - IDLE_LOOKBACK_BLOCKS)
    const fromBlockHex = "0x" + fromBlock.toString(16)

    const rawBalances = (balancesResult && balancesResult.tokenBalances) || []
    const nonZero = rawBalances.filter((t) => {
      if (!t.tokenBalance) return false
      try {
        return BigInt(t.tokenBalance) > 0n
      } catch (e) {
        return false
      }
    })

    // 2) Metadata for each non-zero token.
    const metas = await Promise.all(
      nonZero.map((t) =>
        rpc("alchemy_getTokenMetadata", [t.contractAddress]).catch(() => null)
      )
    )

    // 3) Prices (native + token contracts).
    const contractAddrs = nonZero.map((t) => t.contractAddress)
    const prices = await fetchPrices(contractAddrs)

    const tokens = []

    // Native ETH entry (only if non-zero).
    let ethBalance = 0
    try {
      ethBalance = Number(formatUnits(BigInt(ethBalHex), 18))
    } catch (e) {}
    if (ethBalance > 0) {
      const ethPrice = prices[NATIVE_ETH] || 0
      tokens.push({
        symbol: "ETH",
        name: "Ethereum",
        contract: null,
        balance: ethBalance.toString(),
        valueUsd: Number((ethBalance * ethPrice).toFixed(2)),
        idle: false,
      })
    }

    for (let i = 0; i < nonZero.length; i++) {
      const t = nonZero[i]
      const meta = metas[i] || {}
      const decimals = typeof meta.decimals === "number" ? meta.decimals : 18
      let balance = 0
      try {
        balance = Number(formatUnits(BigInt(t.tokenBalance), decimals))
      } catch (e) {
        balance = 0
      }
      if (!balance) continue
      const price = prices[t.contractAddress.toLowerCase()] || 0
      tokens.push({
        symbol: meta.symbol || "???",
        name: meta.name || "Unknown Token",
        contract: t.contractAddress,
        balance: balance.toString(),
        valueUsd: Number((balance * price).toFixed(2)),
        idle: false,
      })
    }

    // 4) Best-effort idle flags for ERC-20 tokens (capped).
    const idleTargets = tokens
      .filter((t) => t.contract)
      .slice(0, MAX_IDLE_TOKENS)
    await Promise.all(
      idleTargets.map(async (t) => {
        const idle = await isTokenIdle(address, t.contract, fromBlockHex)
        if (idle === true) t.idle = true
      })
    )

    // Sort by USD value desc.
    tokens.sort((a, b) => (b.valueUsd || 0) - (a.valueUsd || 0))

    const totalValueUsd = Number(
      tokens.reduce((sum, t) => sum + (t.valueUsd || 0), 0).toFixed(2)
    )

    if (tokens.length === 0) {
      return NextResponse.json({
        address,
        basename: null,
        totalValueUsd: 0,
        tokens: [],
      })
    }

    return NextResponse.json({
      address,
      basename: null,
      totalValueUsd,
      tokens: tokens.map(({ contract, ...rest }) => rest),
    })
  } catch (err) {
    return NextResponse.json(
      { error: "Couldn't load wallet data. Please try again." },
      { status: 503 }
    )
  }
}
