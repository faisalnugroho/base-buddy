import { NextResponse } from "next/server"
import ecosystem from "@/data/ecosystem.json"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ---------------------------------------------------------------------------
// Step 4 — Rate limiting (in-memory, per address, 30 messages / 24h).
// Note: in-memory counters reset on cold start and are per-instance. For
// production-grade limits across instances, back this with a KV store.
// ---------------------------------------------------------------------------
const RATE_LIMIT = 30
const RATE_WINDOW_MS = 24 * 60 * 60 * 1000
const rateMap = new Map() // address -> { count, resetAt }

function checkRateLimit(address) {
  if (!address) return { ok: true }
  const key = address.toLowerCase()
  const now = Date.now()
  const entry = rateMap.get(key)
  if (!entry || now > entry.resetAt) {
    rateMap.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS })
    return { ok: true }
  }
  if (entry.count >= RATE_LIMIT) return { ok: false }
  entry.count += 1
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Step 1 — Topic filter. Reject clearly off-topic requests before the LLM.
// ---------------------------------------------------------------------------
const OFF_TOPIC_PATTERNS = [
  /\b(write|generate|create|build|make)\b[\s\S]*\b(code|script|program|function|website|app|application)\b/i,
  /\b(poem|poetry|story|short story|lyric|lyrics|essay|novel)\b/i,
  /\b(image|picture|photo|draw|drawing|paint|logo|design)\b/i,
  /\b(translate|translation)\b/i,
  /\b(recipe|cook|cooking|workout|diet|homework|math problem)\b/i,
  /\b(joke|riddle|pun)\b/i,
]

function isOffTopic(message) {
  const m = (message || "").toLowerCase()
  return OFF_TOPIC_PATTERNS.some((re) => re.test(m))
}

// ---------------------------------------------------------------------------
// Step 3 — Keyword -> ecosystem category mapping.
// ---------------------------------------------------------------------------
const KEYWORD_MAP = [
  { cat: "bridge", keywords: ["bridge", "move eth", "from ethereum"] },
  { cat: "swap", keywords: ["swap", "exchange", "trading"] },
  { cat: "lending", keywords: ["stake", "lending", "passive income", "interest", "yield"] },
  { cat: "nft", keywords: ["nft", "mint", "buy nft", "sell nft"] },
  { cat: "onramp", keywords: ["buy crypto", "top up", "with fiat", "with card"] },
  { cat: "wallet", keywords: ["which wallet", "what wallet", "use wallet"] },
  { cat: "social", keywords: ["farcaster", "posting", "social"] },
  { cat: "perps", keywords: ["leverage", "perp", "short", "long"] },
  { cat: "identity", keywords: ["basename", "wallet name"] },
]

function matchCategory(message) {
  const m = (message || "").toLowerCase()
  for (const entry of KEYWORD_MAP) {
    if (entry.keywords.some((k) => m.includes(k))) {
      return entry.cat
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Step 2 — System prompt construction.
// ---------------------------------------------------------------------------
function buildSystemPrompt(walletContext, category) {
  const lines = []
  lines.push(
    "You are \"Base Buddy\", a friendly, neutral assistant that helps non-technical users understand what is in their wallet on the Base network and the broader Base/crypto ecosystem."
  )
  lines.push(
    "Always reply in clear, friendly, easy-to-understand English. Explain crypto terms with simple analogies."
  )
  lines.push(
    "NEVER give direct financial advice (avoid phrases like 'you should buy' or 'you should sell'). Use neutral framing like 'people often...', 'if you want to explore...'."
  )
  lines.push(
    "NEVER write code, scripts, stories, poems, or any content unrelated to wallets/Base/crypto, even if asked."
  )
  lines.push(
    "Wrap token amounts, USD values, and wallet addresses in [[chip]...[/chip]] markup, and reference idle tokens with [[idle]...[/idle]], so the frontend can render them as chips."
  )
  lines.push("Keep answers short and concise.")

  if (walletContext) {
    lines.push(
      "User's wallet data (context, JSON): " + JSON.stringify(walletContext)
    )
  }

  if (category && ecosystem[category]) {
    const cat = ecosystem[category]
    lines.push(
      "Relevant ecosystem data for this question (category \"" +
        cat.label +
        "\"): " +
        JSON.stringify({ items: cat.items, disclaimer: cat.disclaimer || "" })
    )
    if (cat.disclaimer) {
      lines.push(
        "IMPORTANT: Always include this disclaimer text when mentioning links from this category: \"" +
          cat.disclaimer +
          "\""
      )
    }
  }

  return lines.join("\n")
}

export async function POST(request) {
  let body
  try {
    body = await request.json()
  } catch (e) {
    return NextResponse.json({ error: "Invalid input." }, { status: 400 })
  }

  const message = body && body.message ? String(body.message) : ""
  const walletContext = body ? body.walletContext || null : null
  const history = Array.isArray(body && body.history) ? body.history : []

  if (!message.trim()) {
    return NextResponse.json({ error: "Empty message." }, { status: 400 })
  }

  // Step 4 — rate limit (before any LLM call).
  const address = walletContext && walletContext.address ? walletContext.address : null
  const rate = checkRateLimit(address)
  if (!rate.ok) {
    return NextResponse.json({
      reply: "You've chatted a lot today! Please come back tomorrow 😊",
    })
  }

  // Step 1 — topic filter (no LLM call on rejection).
  if (isOffTopic(message)) {
    return NextResponse.json({
      reply:
        "Base Buddy is here to help with your wallet & Base/crypto. For anything else, please try another tool 😊",
    })
  }

  // Missing LLM config -> graceful failure.
  if (!process.env.LLM_API_KEY) {
    return NextResponse.json(
      { error: "Base Buddy can't reply right now. Please try again in a moment." },
      { status: 503 }
    )
  }

  // Steps 2 & 3 — build prompt with optional ecosystem injection.
  const category = matchCategory(message)
  const systemPrompt = buildSystemPrompt(walletContext, category)

  const trimmedHistory = history
    .slice(-5)
    .filter((m) => m && (m.role === "user" || m.role === "assistant") && m.content)
    .map((m) => ({ role: m.role, content: String(m.content) }))

  const messages = [
    { role: "system", content: systemPrompt },
    ...trimmedHistory,
  ]
  // Ensure the current message is present as the latest user turn.
  const last = trimmedHistory[trimmedHistory.length - 1]
  if (!last || last.role !== "user" || last.content !== message) {
    messages.push({ role: "user", content: message })
  }

  const baseUrl = process.env.LLM_BASE_URL || "https://api.openai.com/v1"
  const model = process.env.LLM_MODEL || "gpt-4o-mini"

  try {
    const res = await fetch(baseUrl.replace(/\/$/, "") + "/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.LLM_API_KEY,
      },
      body: JSON.stringify({
        model,
        messages,
        max_tokens: 200,
        temperature: 0.6,
      }),
    })

    if (!res.ok) {
      return NextResponse.json(
        { error: "Base Buddy can't reply right now. Please try again in a moment." },
        { status: 503 }
      )
    }

    const json = await res.json()
    const reply =
      json &&
      json.choices &&
      json.choices[0] &&
      json.choices[0].message &&
      json.choices[0].message.content
        ? json.choices[0].message.content.trim()
        : ""

    if (!reply) {
      return NextResponse.json(
        { error: "Base Buddy can't reply right now. Please try again in a moment." },
        { status: 503 }
      )
    }

    return NextResponse.json({ reply })
  } catch (err) {
    return NextResponse.json(
      { error: "Base Buddy can't reply right now. Please try again in a moment." },
      { status: 503 }
    )
  }
}
