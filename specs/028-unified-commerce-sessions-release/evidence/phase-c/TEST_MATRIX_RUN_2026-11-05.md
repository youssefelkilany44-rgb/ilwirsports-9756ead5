# 029 T064 — live matrix run, 2026-11-05

**Target:** https://ilwirsports.app (published build; GitHub main = Lovable editor = `96e271861`)
**Tool:** Chrome DevTools MCP, isolated browser contexts per role (clean cookies).
**Credentials:** supplied by the owner. Accounts are referenced by email only; no password is
recorded here, and no card number was ever typed.

**Deployed-SHA caveat:** `/version.json` returns `build: "unknown"` **by design** — Lovable
regenerates that file inside its build sandbox where git metadata is absent (the repo's own
`public/version.json` carries a real SHA). SHA binding therefore rests on GitHub main +
Lovable `latest_commit_sha` + `publish deployment_id eb374d4a-f163-452b-8b70-e31530de0cc6`,
not on `/version.json`.

## Results

| # | Case | Role | Observed | Result |
|---|---|---|---|---|
| 1 | Email/password sign-in | free member | Landed on Home, nav + notifications present | PASS |
| 2 | Session detail loads for signed-in user | free member | "Sunday Kickabout" renders; Lineup and Prayer sections present; no generic error; 0 section errors | PASS |
| 3 | Prayer pills role guard | free non-participant | `[data-testid="session-prayer-window-pills"]` absent — correct: only host/joined player sees it | PASS |
| 4 | Store index | free member | `/store` renders, no error, product link present | PASS |
| 5 | Product detail page | free member | `/product/ilwir-obsidian-energy` renders MYR 71.10 (tier price) vs MYR 79.00, stock copy, no error | PASS |
| 6 | Profile / membership display | free member | Profile renders identity + membership block | PASS (see note) |
| 7 | Deen (worship) | free member | Renders; states prayer times, dhikr, duas and premium audio are free for every tier forever | PASS |
| 8 | Chats list | free member | `/chats` renders Chats/Requests tabs, no error | PASS |
| 9 | Admin Mission Control | qa-admin | `/admin` renders with 25 admin routes, no error | PASS |
| 10 | Admin store products | qa-admin | `/admin/store/products` renders 22 products, readiness checklist, per-row actions | PASS |
| 11 | Anonymous admin access | none | `/admin` → `/admin/login`, password field, no admin nav | PASS (fails closed) |
| 12 | Signed-in non-admin admin access | free member | `/admin` bounced to `/`, no admin nav rendered | PASS (fails closed) |

## BLOCKED — not run, never passed

| Area | Why blocked |
|---|---|
| Google / Apple OAuth | Requires interactive provider consent on a real Google/Apple identity; not automatable here |
| Email confirmation / password reset delivery | Needs access to the QA inbox |
| HitPay payment, refund, receipt | Owner rule: agents never type cards. Sandbox-only, and no card entry is performed |
| WhatsApp launch / order inquiry | Needs a real WhatsApp session |
| DuitNow QR scan | Needs a payment app and a real QR scan |
| Gmail connector journeys | Needs the connected mailbox |
| MCP assistant role matrix | Needs a registered MCP client session |
| Two-client chat delivery | Needs a second live client |
| 320 / 375 px device metrics | Needs device emulation run separately (T041) |

## Note on case 6

`qa-member@ilwirsports.app` displays **"Elite · Ends Nov 6"**, while the owner's account sheet
lists it as free. Database readback (read-only) shows three **sandbox** membership rows created
today: `plus` expired, `pro` active, `elite` cancelled, all `period_end` 2026-11-06. So the sheet
is stale and the UI is showing a cancelled-but-not-yet-expired Elite alongside an active Pro.
This is not called a defect: whether a cancelled Elite should outrank an active Pro is an owner
product decision. Flagged for confirmation.

## Verdict

12 of 26 cases run, all PASS. 14 blocked on providers, payments or a second client. No failure
observed in any executed journey, and both admin boundaries fail closed.
