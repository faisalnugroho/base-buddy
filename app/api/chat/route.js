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
  /\b(write|generate|create|buatkan|bikin(?:in)?|tulis(?:kan)?)\b[\s\S]*\b(code|kode|script|program|function|website|app|aplikasi)\b/i,
  /\b(poem|poetry|puisi|story|cerita|dongeng|lyric|lirik|essay|esai|novel)\b/i,
  /\b(image|gambar|picture|foto|draw|gambarin|lukis|logo|design|desain)\b/i,
  /\b(translate|terjemah(?:kan)?)\b/i,
  /\b(resep|recipe|masak|workout|diet|homework|pr matematika)\b/i,
  /\b(joke|lelucon|tebak[- ]?tebakan)\b/i,
]

function isOffTopic(message) {
  const m = (message || "").toLowerCase()
  return OFF_TOPIC_PATTERNS.some((re) => re.test(m))
}

// ---------------------------------------------------------------------------
// Step 3 — Keyword -> ecosystem category mapping.
// ---------------------------------------------------------------------------
const KEYWORD_MAP = [
  { cat: "bridge", keywords: ["bridge", "pindah eth", "dari ethereum"] },
  { cat: "swap", keywords: ["swap", "tukar", "trading"] },
  { cat: "lending", keywords: ["stake", "lending", "passive income", "bunga"] },
  { cat: "nft", keywords: ["nft", "mint", "jual beli nft"] },
  { cat: "onramp", keywords: ["beli crypto", "top up", "dari rupiah"] },
  { cat: "wallet", keywords: ["wallet apa", "pakai wallet apa"] },
  { cat: "social", keywords: ["farcaster", "posting", "social"] },
  { cat: "perps", keywords: ["leverage", "perp", "short", "long"] },
  { cat: "identity", keywords: ["basename", "nama wallet"] },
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
    "Kamu adalah \"Base Buddy\", teman yang ramah dan netral yang membantu pengguna non-teknis memahami isi wallet mereka di jaringan Base dan ekosistem Base/crypto."
  )
  lines.push(
    "Selalu jawab dalam Bahasa Indonesia yang santai dan mudah dimengerti. Jelaskan istilah crypto dengan analogi sederhana."
  )
  lines.push(
    "JANGAN PERNAH memberi saran finansial langsung (hindari kalimat seperti 'kamu harus beli' atau 'kamu harus jual'). Gunakan framing netral seperti 'biasanya orang...', 'kalau mau eksplor...'."
  )
  lines.push(
    "JANGAN PERNAH menulis kode, script, cerita, puisi, atau membuat konten apa pun yang tidak berhubungan dengan wallet/Base/crypto, walaupun diminta."
  )
  lines.push(
    "Bungkus jumlah token, nilai USD, dan alamat wallet dengan markup [[chip]...[/chip]], dan referensi token yang idle dengan [[idle]...[/idle]], supaya frontend bisa menampilkannya sebagai chip."
  )
  lines.push("Jawaban harus singkat dan padat.")

  if (walletContext) {
    lines.push(
      "Data wallet pengguna (konteks, JSON): " + JSON.stringify(walletContext)
    )
  }

  if (category && ecosystem[category]) {
    const cat = ecosystem[category]
    lines.push(
      "Data ekosistem yang relevan untuk pertanyaan ini (kategori \"" +
        cat.label +
        "\"): " +
        JSON.stringify({ items: cat.items, disclaimer: cat.disclaimer || "" })
    )
    if (cat.disclaimer) {
      lines.push(
        "PENTING: Selalu sertakan teks disclaimer ini saat menyebut link dari kategori ini: \"" +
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
    return NextResponse.json({ error: "Input tidak valid." }, { status: 400 })
  }

  const message = body && body.message ? String(body.message) : ""
  const walletContext = body ? body.walletContext || null : null
  const history = Array.isArray(body && body.history) ? body.history : []

  if (!message.trim()) {
    return NextResponse.json({ error: "Pesan kosong." }, { status: 400 })
  }

  // Step 4 — rate limit (before any LLM call).
  const address = walletContext && walletContext.address ? walletContext.address : null
  const rate = checkRateLimit(address)
  if (!rate.ok) {
    return NextResponse.json({
      reply: "Kamu udah banyak ngobrol hari ini! Coba lagi besok ya 😊",
    })
  }

  // Step 1 — topic filter (no LLM call on rejection).
  if (isOffTopic(message)) {
    return NextResponse.json({
      reply:
        "Base Buddy fokus bantu kamu soal wallet & Base/crypto ya. Untuk hal lain, coba tools lain 😊",
    })
  }

  // Missing LLM config -> graceful failure.
  if (!process.env.LLM_API_KEY) {
    return NextResponse.json(
      { error: "Base Buddy sedang tidak bisa membalas, coba lagi sebentar." },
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
        { error: "Base Buddy sedang tidak bisa membalas, coba lagi sebentar." },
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
        { error: "Base Buddy sedang tidak bisa membalas, coba lagi sebentar." },
        { status: 503 }
      )
    }

    return NextResponse.json({ reply })
  } catch (err) {
    return NextResponse.json(
      { error: "Base Buddy sedang tidak bisa membalas, coba lagi sebentar." },
      { status: 503 }
    )
  }
}
