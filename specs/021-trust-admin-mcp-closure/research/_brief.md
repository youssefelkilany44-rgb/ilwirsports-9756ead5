# Team brief — ILWIR SPORTS knowledge-base rebuild (Spec 021, Phase A)

Date 2026-10-17 · Lead: product-director (Fang) · Repo `D:/app/ilwirsports2/_codex_work/phase-c-0929`
Branch `fix/017-launch-blockers`, HEAD = origin/main = live build `e9d1a328a4c7cb236bc17bed8ada1d25d3c3c8fe`. Live: https://ilwirsports.app

## Product in one line
ILWIR SPORTS is a mobile-first Muslim-friendly sports community app for Malaysia (KL/Selangor first): find and host pickup
sessions (futsal, football, badminton, padel, pickleball, tennis), clubs, Flex League ladders (QR-verified matches),
Team Leagues and tournaments, a store (physical kit + digital boosts/PDFs), paid memberships (Free, ILWIR+ RM19.90,
Pro RM49.90, Elite RM99.90), a Deen tab (prayer times, Qibla, dhikr — always free and private), chats, and an MCP
connector so staff/users can operate the app from ChatGPT/Claude. Brand values: Iman, Leadership, Workrate, Ikhlas,
Respect. Tone: disciplined, premium, energetic, respectful. Visual: obsidian/gold/emerald luxury, 375px first-class,
7 locales incl. RTL Arabic/Urdu. Payments: HitPay, SANDBOX only (LIVE = NO-GO, owner-gated).

## Stack
TanStack Start (React 19) on Cloudflare Workers, Supabase (Postgres + RLS + column grants), Lovable publishes from main,
zustand, Vitest, Playwright. Routes in `src/routes/` (359 files: 127 admin.*, 26 settings.*). Server functions
`src/lib/*.functions.ts`. MCP tools `src/lib/mcp/tools/*.ts`, registry `src/lib/mcp/index.ts` (107 tools).
Migrations `supabase/migrations/` forward-only.

## Evidence sources (read, cite path:line)
- Owner ledgers: `OWNER_REQUEST_LEDGER.md` (A–K rows), `evidence/store-first/OWNER_REQUIREMENTS_LEDGER.md` (REQ-STR/PAY/MEM/TLG/FLX/SES/CLB/CHT/DEN/ADM/UUX/NOT/SEO/PRC)
- Spec 020 open ledger: `specs/020-release-journey-closure/open-ledger.json` (204 rows: 152 VERIFY_THEN_IMPLEMENT_OR_CLOSE, 35 OWNER_OR_EXTERNAL_GATE, 17 RECONCILE_STALE_OR_DUPLICATE), `missing-ledger-inventory.md`, `verified-gap-cards.md`
- Live QA reports: `evidence/store-first/PHASE_D_V5_SPEC020_REPORT workbuddy.md` (PHD5-001..007), `PHASE_D_REPORT_2026-10-02.md`, `PHASE_D_REPORT_2026-10-05_WORKBUDDY.md`
- Constitution I–XV: `.specify/memory/constitution.md`
- Superseded first drafts (do NOT trust, may reuse facts after verifying): `specs/021-trust-admin-mcp-closure/_superseded-2026-10-16/`

## Known open findings (verified in repo by lead)
- PHD5-003: `useLocaleStore` module singleton (`src/lib/i18n.tsx:6923`) → SSR renders English for ar/ur → React #418 on every route (live 8/8 probes).
- PHD5-002 duplicate h1 on /membership, /compete. PHD5-004 /store 5.04s outlier.
- Counters: /play (`src/lib/play-page.functions.ts:33-38`) and Home (`src/lib/home.functions.ts:286-291`) count ALL sessions/profiles unfiltered.
- Hardcoded "Kuala Lumpur": `src/components/home/HomeIntro.tsx:39`, `src/components/admin/StoreTodayStrip.tsx:103`.
- Ads: `src/components/ads/AdsterraNativeBanner.tsx` shows "Sponsored slot unavailable" failure card to the public.
- QA products (`qa-free-dua-card`, `qa-ramadan-training-plan`) are publicly visible in the store.
- /sessions radius filter can return an empty dead end (`src/routes/_tabs.sessions.tsx:1342-1403`).
- Admin authority: SQL `has_role(_uid,'admin')` is exact-match → super_admin-only users fail admin RLS/RPCs; ~25 literal `roles.includes("admin")` gates; 15 recipient lookups `.eq("role","admin")`.
- Admin row limits: KPIs summed from capped samples (`.limit(1000/2000/5000)` in admin-store-overview, admin-user-engagement, admin-truth, admin-player-command, admin.functions).
- No merged per-user journey view in admin (only `listRecentUserActivity` analytics_events).
- MCP store gaps G1–G10: restore archived, safe delete, typed draft patch (currently `z.record(z.any())`), customer input schema, publish_at/early_access, video/spin/primary media, typed variants (`z.record(z.string(), z.any())`), signed digital upload, capability fields, packages link.
- Membership: unbuilt perks must say "Coming soon" (`src/lib/membership-perks.ts:176 UNBUILT_PERKS`); paid tier plan IDs NULL → must fail closed; Barakah Fund removed 2026-09-06 and must stay absent.
- CI: no `.env` secret scan; SSR sanitizer marker not in CI review-diff R10; `/version.json` branch/build stale (`__orphan__`/`unknown`).
- Owner-gated: Publish, HitPay LIVE keys, prod data deletes (72 legacy clubs, klklkk tournament), migrations apply, plan IDs.

## QA accounts for Phase D (never commit passwords)
Env file outside repo: `C:/Users/joo/AppData/Local/Temp/ilwir-d5/qa-accounts.env` with QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3. Pro tier account does not exist → Scenario D = BLOCKED.

## Hard rules for every member
- Research only unless your task says to write a file. Never edit `src/`, migrations, or git state. No commits.
- Never invent users, numbers, prices, reviews, stock, analytics. Every external claim gets a URL. Every repo claim gets path:line.
- Negative control: before claiming something is absent in the repo, grep two naming variants.
- Malaysia context matters (HitPay, FPX/DuitNow, Shopee/Lazada norms, PDPA 2010, KL/Selangor).
- Do not message or invoke the Lovable agent.
