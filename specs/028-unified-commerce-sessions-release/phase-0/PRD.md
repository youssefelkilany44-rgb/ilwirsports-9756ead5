# Spec 028 — PRD

## Problem
The store and sessions are ILWIR's revenue and trust core. Multi-rail payments were half-applied (DB live, code unpushed). A live defect offers DuitNow with no QR/account. The admin is not yet a live command center. Session pages have two known runtime defects (R1, R2). Phase C/D never closed for 026/027 work.

## Personas
| Persona | Need | Key surface |
|---|---|---|
| Guest | Buy without an account; claim order later | `/store`, `/product/<slug>`, `/checkout/guest`, confirmation |
| Free member | Join sessions, buy gear, earn Honours | sessions, store |
| ILWIR+ / Pro / Elite | Tier price + features visible before paying; Pro/Elite priority receipt review | PDP, cart drawer, checkout |
| Host | Run a session from one phone: check-in, lineup, arena, polls, share | `/sessions/<id>/host`, arena |
| Staff | Scoped links (league stages, check-in) | staff links |
| Store manager | Products, media, exports, orders | `/admin/store/*`, `/admin/orders` |
| Admin / Owner | Payments command center, live switch, audits | `/admin/store/settings`, `/admin/payments` |
| AI operator (MCP) | Same powers as UI, audited | MCP tools |

## Journeys (must all work at 375px, zero dead clicks)
- J1 Guest buys physical gear with HitPay → paid by webhook → confirmation with order number + tracking QR → claims order after sign-up.
- J2 Member buys with DuitNow → uploads receipt → OCR fills fields → status "In review" → admin approves → paid → entitlements/stock same as HitPay path.
- J3 Member buys a digital drill → only HitPay offered → download appears on confirmation and in orders.
- J4 Admin flips a rail off → checkout on another phone updates within 2 s without reload.
- J5 Admin moves order Paid → Production Locked → Packed → Shipped (J&T number) → Delivered; buyer notified each step.
- J6 Host: Quick Kickoff → scan QR → lineup (bench SUB) → Launch Arena → goals → end → review link shared to WhatsApp.
- J7 Spectator (signed-in) watches score + lineup live.
- J8 Store manager exports TikTok + Shopee workbooks with photo links; preflight lists rejects.
- J9 AI operator creates an advanced product + video + pillar copy + launch broadcast via MCP, every mutation audited.
- J10 Marketing: preview → confirm token → send only to opted-in, opt-out honoured, quiet hours respected.

## Tier acceptance matrix
Values (percentages, points) are read from `src/lib/store-pricing.ts` / server quote — never hardcoded in UI.

| Capability | Guest | Free | ILWIR+ | Pro | Elite |
|---|---|---|---|---|---|
| Browse store / PDP | ✅ | ✅ | ✅ | ✅ | ✅ |
| Member Exclusive products | view, locked CTA "Join to unlock" | locked | per `tier_restriction` | per rule | ✅ |
| Tier price line in cart | sign-in prompt | none | server quote | server quote | server quote |
| Honours earned line | – | ✅ | ✅ | ✅ | ✅ |
| HitPay checkout | ✅ | ✅ | ✅ | ✅ | ✅ |
| DuitNow manual | ✅ if `duitnow_ready` | ✅ | ✅ | ✅ priority queue | ✅ priority queue |
| WhatsApp order | ✅ if `whatsapp_ready` | ✅ | ✅ | ✅ | ✅ |
| Digital products | HitPay only | HitPay only | HitPay only | HitPay only | HitPay only |
| Guest order claim | ✅ | – | – | – | – |
| Join session / RSVP | sign-in | ✅ | ✅ | ✅ | ✅ |
| Live arena spectator | sign-in CTA (D7) | ✅ | ✅ | ✅ | ✅ |
| Review link after session | – | ✅ | ✅ | ✅ | ✅ |

## Success metrics
- 0 unusable rails offered (REAL_DB + DEPLOYED_BROWSER).
- Rail toggle → checkout reflects ≤ 2 s.
- 0 whole-page error boundaries on `/sessions/*` signed-out and signed-in.
- Mission Control score ≥ 80 (Phase D rubric), error gate 0, CLS ≤ 0.1 at 375/390/430/768.
- MCP registry = 155 tools, 100 % of mutations audited.
- TikTok/Shopee workbooks: header/sheet parity 100 % vs owner templates.

## Non-goals
New tracking SDK · new test suites (D1) · new store admin area · enum changes to `order_status` · HitPay live switch without owner · WhatsApp mass marketing blasts · AggregateRating without real reviews · regenerated logos/Arabic/faces.
