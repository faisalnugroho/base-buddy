import { NextResponse } from "next/server"
import { resolveBasename, withTimeout } from "@/lib/base"
import { isEthAddress, isBasename } from "@/lib/format"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

const RESOLVE_TIMEOUT_MS = 8000

export async function POST(request) {
  let body
  try {
    body = await request.json()
  } catch (e) {
    return NextResponse.json(
      { error: "Input tidak valid." },
      { status: 400 }
    )
  }

  const input = (body && body.input ? String(body.input) : "").trim()
  if (!input) {
    return NextResponse.json(
      { error: "Input tidak valid." },
      { status: 400 }
    )
  }

  // Already an address — echo it back.
  if (isEthAddress(input)) {
    return NextResponse.json({ address: input, basename: null })
  }

  if (!isBasename(input)) {
    return NextResponse.json(
      { error: "Format Basename tidak valid." },
      { status: 400 }
    )
  }

  try {
    const address = await withTimeout(
      resolveBasename(input),
      RESOLVE_TIMEOUT_MS,
      "rpc-timeout"
    )
    if (!address) {
      return NextResponse.json(
        { error: "Basename tidak ditemukan" },
        { status: 404 }
      )
    }
    return NextResponse.json({ address, basename: input })
  } catch (err) {
    // RPC failure or timeout.
    return NextResponse.json(
      { error: "Gagal menghubungi jaringan Base, coba lagi." },
      { status: 503 }
    )
  }
}
