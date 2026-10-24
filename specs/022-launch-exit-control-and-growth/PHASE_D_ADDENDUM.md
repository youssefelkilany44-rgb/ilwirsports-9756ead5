# PHASE_D_ADDENDUM — 022 Phase C.2 live checks

Added 2026-10-24 by Phase C.2. Phase D runs these in addition to its existing lanes.
Accounts are storageState only (never a typed password). Evidence classes follow
`AGENTS.md`: SOURCE_READY, LOCAL_TESTED, LOCAL_RUNTIME_PROVEN, LIVE_DB_PROVEN,
PROVIDER_PROVEN, DEPLOYED_BROWSER_PROVEN. Nothing here is claimed as proven yet.

Rows marked **(pending build)** depend on a C.2 item that is not finished in the
Phase C.2 commits (see the NOT DONE list in `tasks.md`). Phase D runs them only after
the item lands, and does not count them as passed before then.

| # | Check | Route | Account role | Steps | Expected | Evidence class |
|---|---|---|---|---|---|---|
| 1 | Conduct-hash parity: DB hash equals app hash | the conduct acceptance step in the league join flow (Phase D confirms the route) | member (storageState) | Accept the conduct code; compare the stored hash with the app's computed hash | Identical hashes, after the whitespace trim fixed in `084a2630b` | LIVE_DB_PROVEN |
| 2 | Realtime roster after `095000` (`session_participants`) | `/sessions/$sessionId` | host + member in two browsers | Member joins; host's roster updates without reload | Roster row appears within 5 s | DEPLOYED_BROWSER_PROVEN |
| 3 | Review submit: member, guest, verified | `/sessions/$sessionId/review` | member, guest (order-free link), verified member | Submit one review in each role | Each accepted once; duplicate refused with a plain message | DEPLOYED_BROWSER_PROVEN |
| 4 | Recap JSON-LD and private-session refusal | the recap route linked from `sitemap-recaps.xml` (Phase D confirms the path); a private session id | anonymous | Fetch recap; fetch a private session's recap | Public: valid Event/Review JSON-LD (Rich Results Test). Private: refused, no data | LOCAL_TESTED then DEPLOYED_BROWSER_PROVEN |
| 5 | MCP confirm tokens live: ledger table, replay refused | MCP `store_*` preview then confirm | staff (admin/store_manager) | Preview a product change; confirm once; confirm the same token again | First confirm applies; replay returns a refusal, no second audit row | LIVE_DB_PROVEN |
| 6 | Orders page: digital vs physical tracking | `/orders` | member with one digital order and one physical order (storageState) | Open both cards and their timelines | Digital: download stepper, no courier, no packed/shipped steps. Physical: courier card only with a number; TRACK only for an https link, else number + copy | DEPLOYED_BROWSER_PROVEN |
| 7 | `/library` downloads | `/library` | member with a digital entitlement | Tap Download; then force a refused link (revoked entitlement) | Download saved in the same tab, page stays; refusal shows the plain message with Try again. Edge "blocked" page must not appear | DEPLOYED_BROWSER_PROVEN (Edge and Chrome; Edge is UNVERIFIED until run) |
| 8 | External link types on a real phone | session page, store PDP, order card, gallery | member | Tap each: WhatsApp share (whatsapp://), maps link, share sheet, photo save, tel/mailto | Each opens its app or saves the file; none is a dead button; photo save falls back to a new tab | DEPLOYED_BROWSER_PROVEN on iOS Safari and Android Chrome |
| 9 | HitPay settings page: sandbox keys entered, mode toggle, webhook list **(built in C2-05, not yet run live)** | `/admin/payments` | admin | Enter sandbox keys (write-only); confirm "set · ends in ••••" shows; check the webhook URL copy and the last five deliveries | Keys never shown back; mode stays sandbox; no live switch without GO LIVE | LIVE_DB_PROVEN then PROVIDER_PROVEN (sandbox only) |
| 10 | Store scenario list from C2-06 **(pending doc, C2-06)** | every scenario in `specs/022-launch-exit-control-and-growth/evidence/phase-c2/store-scenarios.md` | guest, member, admin | Walk each scenario on the live URL | Each has its empty, loading, error and success state; no raw error text | DEPLOYED_BROWSER_PROVEN |
| 11 | Author page and Person JSON-LD in Rich Results Test **(pending build, C2-08)** | `/authors/$slug`, one article byline | anonymous | Open the author page; run Rich Results Test on it | Person JSON-LD valid; only real public sameAs links; no private fields | PROVIDER_PROVEN (Google Rich Results Test) |
| 12 | AdSense trust pages reachable from footer and drawer **(pending build, C2-08)** | `/privacy`, `/about`, `/contact`, `/disclaimer`, `/editorial-policy`, `/cookies`, `/terms`, `/faq` | anonymous and member | Reach each page from the footer and from the mobile drawer; check canonical and sitemap entry | All 200, all indexable, all linked in both places | DEPLOYED_BROWSER_PROVEN |
| 13 | Migration probe run (read-only) | live DB | coordinator (postgres role via the Lovable connector) | Run `scripts/out/probe-1.sql` and `probe-2.sql`; read every `present = false` row | Each false row is either applied under another version, or listed for an owner decision | LIVE_DB_PROVEN (read-only) |
| 14 | HitPay key entry is write-only, and the migration `20261024100000_hitpay_admin_settings.sql` is applied **(built in C2-05, not yet run live)** | `/admin/payments`, HitPay settings panel | admin (storageState) | Save one sandbox key; reload the page; read the network response and the audit log | The value is never shown or returned; the card shows "Saved · ends in ••••" for the API key and "Saved" with no fragment for a salt; the audit row holds the slot only, never the value | LOCAL_TESTED (PGlite) then LIVE_DB_PROVEN |
| 15 | Sandbox to live switch is refused without its gates **(built in C2-05, not yet run live)** | `/admin/payments`, Switch to live | admin (storageState) | Try LIVE without the phrase, without the saved live pair, and with a failing probe; then switch back to sandbox | Each refusal says why, in plain words, and the mode stays sandbox; sandbox switch needs no phrase | LOCAL_TESTED (refusals), then DEPLOYED_BROWSER_PROVEN in sandbox only; no live switch in Phase D without the owner's GO LIVE |
| 16 | MCP publish reports audit failures, never silently **(built in C2-06, not yet run live)** | MCP `store_publish_product_with_confirmation` | staff (store_manager or admin) | Preview then confirm a publish of one test product | Response carries `audit_failed: false` on a healthy audit write; a failed write returns `audit_failed: true` with `audit_trace_id` that matches the server log line | LIVE_DB_PROVEN for the healthy path; the failure path is LOCAL_TESTED only |

## Gate notes for Phase D

- Do not change the HitPay mode. Sandbox stays sandbox until the owner says so.
- Do not run a local production build. Lovable builds the pushed SHA; verify `/version.json`.
- A passing check here is not a deploy. A push is not a deploy.
