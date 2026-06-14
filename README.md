# Base Buddy

Mobile-first web app that helps non-technical users understand their crypto
wallet on the **Base** network through a friendly AI chat assistant, a portfolio
dashboard, and a curated Base ecosystem directory.

Fully **non-custodial**: users only provide a wallet address or Basename. No
wallet connection, no signatures, no private keys — ever.

## Tech stack

- **Next.js (App Router)** — deploy on Vercel
- Plain CSS with design tokens (no UI framework)
- **viem** for Basename resolution + native ETH balance (any Base mainnet RPC)
- **Alchemy** (Base mainnet, read-only) for ERC-20 balances, metadata, USD
  prices, and best-effort idle detection
- Bring-your-own **LLM** (any OpenAI-compatible Chat Completions endpoint)
- State persistence: browser `localStorage` only (no database)

## Project structure

```
app/
  layout.js              Root layout, Google Fonts (Inter / Space Grotesk / JetBrains Mono)
  globals.css            Design tokens + all component styles
  page.js                Landing (/)
  home/page.js           Chat with Base Buddy (/home)
  dashboard/page.js      Token portfolio (/dashboard)
  ecosystem/page.js      Base ecosystem directory (/ecosystem)
  api/resolve/route.js   POST: resolve Basename -> address
  api/wallet/route.js    POST: fetch token balances for an address
  api/chat/route.js      POST: topic filter + ecosystem injection + LLM call
components/
  Mascot.js              Buddy blob mascot (scalable, optional bobbing)
  BottomNav.js           Home / Dashboard / Ecosystem tabs
  RichText.js            Renders [[chip]]/[[idle]] markup as styled chips
  Footer.js              Required "Created by @zkfync" credit
lib/
  base.js                viem client + Basename resolver (server)
  format.js              validation + formatting helpers
  storage.js             localStorage / sessionStorage helpers (client)
data/
  ecosystem.json         Bundled ecosystem directory data
```

## Setup

```bash
npm install
cp .env.example .env.local   # fill in the values below
npm run dev
```

Open http://localhost:3000

## Environment variables

| Variable          | Required | Purpose                                                        |
| ----------------- | -------- | -------------------------------------------------------------- |
| `BASE_RPC_URL`    | optional | Base mainnet RPC (defaults to `https://mainnet.base.org`)      |
| `ALCHEMY_API_KEY` | yes      | ERC-20 balances, metadata, USD prices, idle detection (`/api/wallet`) |
| `LLM_API_KEY`     | yes      | OpenAI-compatible LLM key (`/api/chat`)                        |
| `LLM_BASE_URL`    | optional | LLM endpoint base (defaults to `https://api.openai.com/v1`)    |
| `LLM_MODEL`       | optional | Model name (defaults to `gpt-4o-mini`)                         |

> The "Base MCP / AgentKit (read-only)" onchain data layer is implemented in
> `app/api/wallet/route.js` using Alchemy's read-only Base mainnet endpoints.
> Swap in another provider there if you prefer — the frontend contract is the
> JSON shape documented in that file.

## Deploy to Vercel

1. Push this folder to a Git repo.
2. Import the repo in Vercel.
3. Add the environment variables above in **Project Settings → Environment
   Variables**.
4. Deploy. The App Router API routes run as serverless functions automatically.

## Notes & out of scope

- NFTs, multi-wallet support, Telegram alerts, wallet connect/signing, payments,
  and a Chrome extension are intentionally **out of scope** for this version.
- Chat is rate-limited to 30 messages per address per 24h (in-memory).
- Idle detection ("Idle 90+ days") is best-effort via Alchemy asset transfers;
  if history is unavailable the flag is simply omitted.

Created by [@zkfync](https://x.com/Zkfync)
