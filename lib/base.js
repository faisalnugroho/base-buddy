// Server-side Base mainnet helpers (Basename resolution + native ETH balance).
// Uses viem against any Base mainnet RPC (BASE_RPC_URL).
import { createPublicClient, http, namehash, getAddress } from "viem"
import { base } from "viem/chains"
import { normalize } from "viem/ens"

// Base mainnet L2 Resolver for Basenames (.base.eth).
const BASENAME_L2_RESOLVER = "0xC6d566A56A1aFf6508b41f6c90ff131615583BCD"

const RESOLVER_ABI = [
  {
    inputs: [{ name: "node", type: "bytes32" }],
    name: "addr",
    outputs: [{ name: "", type: "address" }],
    stateMutability: "view",
    type: "function",
  },
]

export function getRpcUrl() {
  return process.env.BASE_RPC_URL || "https://mainnet.base.org"
}

export function getPublicClient() {
  return createPublicClient({
    chain: base,
    transport: http(getRpcUrl()),
  })
}

const ZERO = "0x0000000000000000000000000000000000000000"

// Resolve a Basename (e.g. "isal.base.eth") to a checksummed address.
// Returns null when the name has no address record.
export async function resolveBasename(name) {
  const client = getPublicClient()
  let node
  try {
    node = namehash(normalize(name))
  } catch (e) {
    return null
  }
  const address = await client.readContract({
    address: BASENAME_L2_RESOLVER,
    abi: RESOLVER_ABI,
    functionName: "addr",
    args: [node],
  })
  if (!address || address.toLowerCase() === ZERO) return null
  return getAddress(address)
}

// Wrap a promise with a timeout so RPC hangs don't block the request.
export function withTimeout(promise, ms, label = "timeout") {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error(label)), ms)
    ),
  ])
}
