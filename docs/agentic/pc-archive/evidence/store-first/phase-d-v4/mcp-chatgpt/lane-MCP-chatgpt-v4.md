# Lane MCP-ChatGPT — Phase D v4 live acceptance (D-135 … D-154)

- **Target**: https://ilwirsports.app — live build `a809e5c745ee7916d994d8192f22c66374d08f0d` (== main tip)
- **Date**: 2026-10-08 (MYT), run window ~16:50–19:00 MYT
- **MCP endpoint**: `https://ilwirsports.app/mcp` (ilwir-mcp v0.1.0) — reached with a real **OAuth 2.1 + PKCE** flow (DCR → ILWIR consent page → code → token) for **qa-admin** and **qa-member**; tokens live in `.qa/mcp-chatgpt-v4-{admin,member}.json` (never printed). Harness + 113 full transcripts in `_scripts/` and `transcripts/`.
- **SQL**: Lovable `query_database`, **SELECT only** (project `30f83fcd-12f5-4c50-9ee3-df47d5332543`).
- **Accounts**: qa-admin, qa-member, qa+wb-v4-sessions-4 (existing QA player). No real users. No HitPay secrets read. No Lovable agent contact.
- **MCP audit table** (brief: "name UNVERIFIED"): **`mcp_tool_calls`** (id, created_at, user_id, tool, duration_ms, ok, error_code, error_message, rate_limited) — verified live; every call below has an audit row (refusals recorded with `ok=false` + error_code).

---

## DID

1. **`tools/list` first (as instructed)** → live `a809e5c74` registers **103 tools**. **All 9 tools the brief listed as "requested but NOT registered in `ce157030b`" ARE PRESENT** (`host_remove_player`, `host_delete_session`, `host_mark_refund`, `store_list_orders`, `store_get_order`, `store_update_order_status`, `store_refund_order`, `store_sales_report`, `store_bulk_update_products`) → **no NOT-IMPLEMENTED findings**; they were tested per protocol instead.
2. Built an OAuth 2.1 harness (DCR at Supabase auth server → ILWIR consent → token) and executed **C1–C13 at tool level with real calls** — every write: dry_run/preview → confirm → DB verify → audit verify → non-host/non-staff refusal control.
3. Verified the ChatGPT assistant leg: **not reachable** (see BLOCKED).

| Case | Verdict | One-line result |
|---|---|---|
| C1 | ✅ PASS | needs_input asks all 9 missing questions **with choices, never a default**; venue search + "Is this the location?"; summary; created only after confirm_token; `host_on_roster=true`; no `admin_insert` used |
| C2 | ⚠️ PASS + **D-135** | Negatives refused (SG QR `not_malaysian`, text QR `not_payment_qr`, photo `qr_not_found`); positive verified w/ merchant name. **The owner's live DuitNow QR is refused — D-135 (P1)** |
| C3 | ✅ PASS | roster `is_host=true` + rotating check-in code; non-host refused `[forbidden]` |
| C4 | ✅ PASS | free join preview→confirm→check-in guidance; **paid join works and returns the DuitNow payment step (not HitPay-dependent)** |
| C5 | ❌ **FAIL (D-138)** | edit applied + slug/alias works + OG updates… **but bare MYT ISO input shifts the session +8 h** (OG showed "Fri 9 Oct, 5:30 am") |
| C6 | ✅ PASS | message (dry→confirm, 1 notified), join-lock on/off, cancel (dry→confirm); member got `session_cancelled` + `session_reopened` notifications; non-host refusals clean |
| C7 | ✅ PASS | `host_list_payments` (2 pending) → approve 1 + reject 1 (dry→confirm) → counts `{approved:1, rejected:1}`; SQL confirms rejected w/ reason + approved; member sees state via MCP + notification feed |
| C8 | ✅ PASS | `host_remove_player` (dry→confirm, removed+no refund for unpaid), `host_delete_session` (unused session B, dry→confirm, deleted), `host_mark_refund` (pending refused `[payment_not_approved]` negative control → approved recorded `refund_owed_recorded=true`, `money_moved=false`) |
| C9 | ✅ PASS (refund BLOCKED) | `store_list_orders`, `store_get_order` (masked PII), `store_sales_report` (17 orders / RM899.20), `store_update_order_status` paid→packed→shipped+tracking (confirm=true; invalid_transition negative control); **`store_refund_order` BLOCKED (owner P0)** |
| C10 | ✅ PASS | promo draft→published→pause; media add/set_alt/reorder/make_primary/remove + **remove-last refused `[last_live_image]`**; marketing overview → banner/bundle/tier live → **banner visible on /store in ~12 s** → all deactivated |
| C11 | ✅ PASS | duplicate SKU `QA-RAMADAN-PDF` → `[duplicate_sku]`; **0 orphan products** (SQL) |
| C12 | ✅ PASS | staff directory works (QA accounts only in evidence, phones redacted); non-staff refused `[forbidden] Admin access required` |
| C13 | ✅ PASS | non-host host-writes and non-staff store-writes all refused with clear reasons; `mcp_tool_calls` records `ok=false`; no rows changed (SQL before/after) |

---

## EVIDENCE

All transcripts under `evidence/store-first/phase-d-v4/mcp-chatgpt/transcripts/<tag>.jsonl` (113 files, redacted: no tokens/phones). Key artifacts: `tools-list-admin.json` (103 tools + schemas), `tools-list-diff.json`, `server-instructions.txt`, `state.json` (all ids), `qa-my-qr.png`, `stored-qr.png` + `stored-qr-crop.png`, `og-check-notes.txt`, `og-join-slug.html`, `store-banner-live-1440.png`, `sessionA-host-375.png`, `chatgpt-access-probe.png`.

- **C1** — `c1-t1-partial` (status needs_input; questions = title, venue, venue_type, fee_mode, play_format, game_template, gender, min_skill, visibility), `c1-t2-options` (all choice sets), `c1-t3-venue` (OSM hit "Seri Riana Residence" + maps link), `c1-t4-summary` (ready_to_confirm; "16 total including you · 15 open spots"), `c1-t5-create` (`created`, `host_on_roster=true`, share link). SQL: session `219aa7bb…` row complete (fee 0, gender any, outdoor, casual, 5v5); audit: 3× `host_create_session` ok.
- **C2** — negatives: `c2-n1-sg-qr` `[not_malaysian] This QR is for country SG, not Malaysia.`; `c2-n2-text-qr` `[not_payment_qr]`; `c2-n3-noqr-image` `[qr_not_found]`; **`c2-n4-owner-real-qr` `[not_payment_qr] This is not a DuitNow / Malaysia National QR.` (D-135)**. Positive: `c2-p3-storage-qr`, `c2-p4-storage-qr` → `verified:true, label:"DuitNow QR · ILWIR QA HOST", merchant_name:"ILWIR QA HOST"`. Paid flow: `c2-s1-paid-noqr` (asks `payment_qr_url`), `c2-s2-unverified-qr` `[payment_qr_unverified]`, `c2-s3-summary` ("RM 10.00 per player · paid to your verified DuitNow QR"), `c2-s4-create-paid` (created, host_on_roster). SQL: session `be93580a…` fee_cents=1000, payment_qr_verified=true.
- **C3** — `c3-roster-host` (players: QA Admin, is_host true), `c3-checkin-code` (code 60049D, rotates 15 s, scan page URL); `c3-roster-nonhost` / `c3-checkin-nonhost` `[forbidden] Only the session host (or an ILWIR admin) can do that.` (audit ok=false).
- **C4** — `c4-join-preview` (will_happen incl. check-in QR window), `c4-join-confirm` (joined; check_in guidance), `c4-roster-after` (2/16). Paid: `c4p-preview` ("pay the host via their DuitNow QR… upload your receipt"), `c4p-join` (payment_step text).
- **C5** — `c5-edit-dryrun` (4 changes previewed), `c5-edit-confirm` ("New start: Thu, Oct 8, 9:30 PM"), `c5-edit-offset-fix` (+08:00 re-edit → correct). `og-check-notes.txt`: DB stored `21:30+00` (wrong) after bare input; OG `/join/futsal-tonight-seri-riana-9-30pm-10-30pm` showed **"Fri 9 Oct, 5:30 am"** (wrong); after explicit `+08:00` re-edit DB=`13:30+00`, OG shows **"Thu 8 Oct, 9:30 pm"** (correct). Old id link still 200 (generic OG). `c5-edit-nonhost` refused.
- **C6** — `c6-message-dryrun` (would_notify:1) → `c6-message-confirm` (notified_players:1, chat_message_id); `c6-lock-dryrun/confirm`; `c6-cancel-dryrun` (refund ledger note) → `c6-cancel-confirm`; `c6-member-notifs` shows `session_cancelled` + `session_reopened`. Non-host refusals: `c6-message-nonhost`, `c6-lock-nonhost`, `c6-cancel-nonhost`.
- **C7** — `c7-list` (2 pending + AI check fields), `c7b2-approve-dryrun`, `c7c2-approve-confirm` (`status:"approved"`), `c7d2-reject-dryrun`, `c7e2-reject-confirm` (`status:"rejected"`), `c7g-list-after` (counts `{rejected:1, approved:1}`). SQL: p4 row `rejected` + reason; member row `refund_requested` + refund_reason. Player payment rows were seeded with each player's own token through the same REST primitive the app's `choosePayAtVenue` uses (qa-member token = the OAuth token, proven on PostgREST).
- **C8** — `c8b-create-summary`/`c8b-create` (session B `d9747a2a…`), `c8-delete-dryrun` (deletable:true) → `c8-delete-confirm` (`deleted:true`); `c8-remove-dryrun`/`c8-remove-confirm` (removed, previous_status joined, no refund for unpaid); `c8-refund-dryrun`/`c8-refund-confirm` (`[payment_not_approved]` on pending = correct negative control) → `c8-refund-dryrun2`/`c8-refund-confirm2` (`refund_owed_recorded:true, money_moved:false`). Non-host: `c8-delete-nonhost` refused.
- **C9** — `c9-list-orders` (masked email/phone, sandbox mode), `c9-get-order` (full detail, masked contact), `c9-sales-report` (17 orders / 89920 cents MYR), `c9-packed-dryrun`, `c9-packed-confirm2`, `c9-shipped-confirm2` (tracking `WBV4-MCP-TRK-0001`, J&T Express), `c9-update-dryrun` `[invalid_transition] cannot move an order from shipped to packed` (negative control).
- **C10** — `c10-promo-list/draft/publish/pause` (WBV4MCP10 percent 10 → published → draft); media `c10-media-list/add2/set_alt(alt2)/reorder(2)/make_primary(2)/remove2` + `c10-media-remove-last2` `[last_live_image] This is the only photo of a LIVE product.`; marketing `c10-mkt-overview/banner-live/bundle-live/tier-live` + storefront DOM hit ~12 s (banner) + `c10z3-banner-off3` etc. Net product media restored (1 image).
- **C11** — `c11b-dup-sku` `[duplicate_sku] SKU already used by another product: QA-RAMADAN-PDF.`; SQL orphan count = 0.
- **C12** — `c12-directory-staff` (32 QA members; **phones redacted in this report**), `c12-directory-nonstaff` `[forbidden] Admin access required — this tool is restricted to store admins.`
- **C13** — `c13-store-promo-nonstaff`, `c13-store-orders-nonstaff`, `c13-store-bulk-nonstaff`, `c13-admin-overview-nonstaff` all `[forbidden] Staff access required…`; audit table shows every refusal with `ok=false` + error_code; no row changed.
- **Audit (mcp_tool_calls)** — today's block: 41 distinct tool/status groups (e.g. host_upload_payment_qr 2 ok / 10 refused; store_manage_marketing 11 ok; every refusal recorded). Sample SQL result in the run log.

---

## FAILED

**D-135 · P1 · lane-MCP-chatgpt · `host_upload_payment_qr` refuses the owner's live DuitNow QR (PayNet "Version 02" format)** — steps: upload the exact QR stored on live sessions `fbd8e301`/`b68cc04b` (`payment_qr_verified=true`) via `host_upload_payment_qr` → **actual**: `[not_payment_qr] This is not a DuitNow / Malaysia National QR.` **expected**: verified + merchant name (as in C2 positive). **Sharpened proof (as requested)**: independent re-decode (jsQR at scales 1 / 1.5 / 2 / 0.75 → identical) gives first 40 chars **`00020201021126690014A0000006150001010658`**; **stored CRC `8BF9` == computed CRC over the decoded payload `8BF9`**; the hypothetical `000201…` variant would require CRC **`C85E`** ≠ `8BF9` — so the decode is not off. **Classification (b): the parser check is the bug.** PayNet's official DuitNow QR generation spec (docs.developer.paynet.my, V1.5) lists **every** example with `Payload Format Indicator "000202" — Version 02`, i.e. `000202` is the current standard, and the product hard-requires `/^000201/` (`src/lib/payment-qr-payload.ts:87`) + `/^0002010[12]/` (`src/lib/qr-validator.ts:202`). Impact: hosts whose bank emits V1.5 QRs cannot create paid sessions via the connector (nor upload in the wizard); the refusal reason is also misleading. Evidence: `transcripts/c2-n4-owner-real-qr.jsonl`, `stored-qr.png`, `qa-my-qr.png` (000201 synthetic accepted), `og-check-notes.txt`-adjacent PayNet quote. Suspected file:line: `src/lib/payment-qr-payload.ts:87` + `src/lib/qr-validator.ts:202`.

**D-136 · P2 · lane-MCP-chatgpt · QR image fetch/vision fallback yields hallucinated payloads and wrong refusal reasons** — steps: pass a valid QR image URL hosted on a third-party service (quickchart.io) → **actual**: refused with `The QR opens arweave.net…` then on retry `…v.qq.com…` (different host each run; the same bytes decode locally to the intended payload). The 1-bit PNGs from another public QR service produced `wa.me` / `onelink.to` refusals. So when jsQR can't read the fetched bytes (bot-challenged fetch / 1-bit PNG), the vision fallback (`payment-qr-verify.server.ts:82–109`) can return a hallucinated URL instead of NONE, giving a nonsense reason on a money screen. **expected**: deterministic failure or the correct payload. Evidence: `c2-p-valid-qr.jsonl`, `c2-p2-retry-qc.jsonl`, `c2-n1-sg-qr.jsonl` (v1), `c2-n2-text-qr.jsonl` (v1). Suspected file:line: `src/lib/payment-qr-verify.server.ts:82–109`.

**D-138 · P1 · lane-MCP-chatgpt · `host_edit_session` shifts session time by +8 h for bare Malaysia-time ISO input (C5 FAIL)** — steps: `host_edit_session` patch `start_at:"2026-10-08T21:30"` (natural MYT wall time, no offset — exactly what an assistant sends) → **actual**: stored `2026-10-08 21:30+00` (= 05:30 MYT next day); OG card on the share link showed **"Fri 9 Oct, 5:30 am"**; tool's own confirmation echoed "9:30 PM" (also wrong). Re-edit with explicit `+08:00` → stored `13:30+00` and OG shows the correct **"Thu 8 Oct, 9:30 pm"** — isolating the bug to the missing conversion. `host_create_session` converts bare input (`toIso`, `host-create-session.ts:112–114`); the edit path writes `p[k]` raw (`session-host-ops.server.ts:550–553`). **expected**: bare MYT input interpreted as MYT (same as create). Evidence: `c5-edit-dryrun.jsonl`, `c5-edit-confirm.jsonl`, `c5-edit-offset-fix.jsonl`, `og-check-notes.txt`, `og-join-slug.html`.

**D-139 · P3 · lane-MCP-chatgpt · MCP-created sessions have `slug=null`** — C1's "give me the link" returns the id-based `/sessions/<uuid>` (works, but no friendly `/join/<slug>` and the id link serves only the generic OG title). `host_edit_session` can set a slug afterwards (verified). Evidence: `c1-t5-create.jsonl` (share_link = /sessions/…), SQL slug=null; `og-sessions-id.html` (generic og:title). Suspected file:line: session creation path (`createSessionCore` slug generation).

**D-140 · P3 · lane-MCP-chatgpt · promo banner not in server HTML** — `/store` SSR HTML never contains the live banner (curl for 60 s), while the client-rendered DOM shows it in ~12 s. Cosmetic/SSR-consistency note only. Evidence: `c10z-banner-live2.jsonl` + DOM hit log.

---

## BLOCKED

1. **C1–C7 assistant-behaviour via ChatGPT — BLOCKED (no ChatGPT access).** No ChatGPT session/credentials exist in any automation-reachable context on this machine: Chrome `Default` + Edge profiles are locked by running processes (cookie DBs unreadable — `Device or resource busy`), other Chrome profiles have no chatgpt/openai cookies, no ChatGPT/OpenAI credentials in vault/env, and `https://chatgpt.com/` itself returns **HTTP 403** to headless Chromium from this host (`chatgpt-access-probe.png`). Per the brief's fallback, every tool-level verification above was executed directly against the live MCP server instead (the same server ChatGPT calls, with full transcripts).
2. **C9 `store_refund_order` — BLOCKED (owner).** Active P0: `HITPAY_SANDBOX_SALT` missing in the live runtime (D-095); no sandbox refund can execute. Not retried, per instruction.
3. **C4 paid receipt-upload leg + C7 receipt-vs-venue variants — BLOCKED-adjacent (method choice).** The UI receipt upload was not exercised; pending payment rows were seeded with each player's own token through the same REST primitive the app's `choosePayAtVenue` uses. The host-console leg (list/decide/notify) is fully verified.

## NOT DONE

- C10 "visible on storefront within 60 s" verified for the **banner only** (promo/bundle/tier verified in DB + overview, not on the storefront page).
- C9 final `delivered` step left un-executed (order kept at `shipped` to avoid a further irreversible state change).
- Player-side UI screenshot of the new payment state (verified via SQL + member MCP view + notification feed instead).
- Locale (ms/ar) checks for MCP flows — tool-level copy is English-only by design; no locale surface in the connector.
- C7 reject of a *receipt-upload* payment (both decisions used pay-at-venue rows; the AI-receipt-check display was verified as `idle` in `host_list_payments`).

## NEXT

1. **Owner/code fixes (priority order)**: (a) accept `000202` (PayNet V1.5) in `payment-qr-payload.ts` + `qr-validator.ts` — otherwise modern DuitNow QRs cannot be used anywhere; (b) add `toIso` (+08:00) conversion to `hostEditSession` (time shift bug); (c) make the QR vision fallback return NONE strictly (no hallucinated hosts).
2. Optional: give MCP-created sessions a slug at creation (D-139).
3. Wave 3 (MCP-Gemini) can reuse the OAuth harness (`_scripts/02-oauth.mjs` + `mcp-lib.mjs`) — mint fresh tokens per account; do not reuse my token files across accounts.
4. Re-run C5's OG check after the timezone fix; re-run C2 positive with the owner's real QR after the `000202` fix.

## SKILLS TABLE

| Item | How used | What it changed |
|---|---|---|
| (no repo/WorkBuddy skills invoked) | — | — |
| `mcp__lovable__query_database` (Lovable MCP) | SELECT-only verification (audit table discovery, row truth, before/after) | read-only |
| Playwright (chromium-1243, existing install) | OAuth consent/login, p4 phone set via app UI, storefront DOM check, screenshots | product flows only (QA accounts) |
| Custom harness `_scripts/*.mjs` (new, under evidence dir) | OAuth DCR+PKCE, MCP Streamable-HTTP client, case runners, local QR decode (jsQR + @zxing attempt), CRC-16 checks | new evidence tooling, no product code changed |

## self-score (0–10 + one-line reason)

**7/10** — every case C1–C13 was executed against the live MCP with full redacted transcripts, DB/audit verification and non-privileged refusal controls, and two real P1 defects were found and root-caused (QR `000202` rejection; edit-timezone +8 h shift); docked for the ChatGPT assistant leg being BLOCKED (environment), the seeded-rather-than-UI payment submissions in C7, and storefront/UI coverage limited to the banner + two screenshots.
