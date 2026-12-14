# App audit ledger

The record of which areas of ILWIR Sports have been audited, when, and what came out of
each pass. Read this before picking the next batch. Update it at the end of every audit run.

Dates are Asia/Kuala_Lumpur. "Undated" means the pass is known to have happened (it is in a
report or a memory note) but no date survived; it is not an invented date.

## Areas

| Area | State | Last pass | Outcome |
| --- | --- | --- | --- |
| Sessions: lifecycle, attendance, payments display, QR, roster, chat | audited (scanner batch 1), findings being re-derived | 8 Dec 2026, re-derived 14 Dec 2026 | The three batch-1 labels could not be stood behind on 14 Dec. Re-derivation so far: the "manual-entry preview mismatch" no longer reproduces - `lookupParticipantForScan` refuses a bare UUID or a credential-less URL with `needs_qr`, which is what `runScan` enforces, and three tests pin it. The stated "jsonb/text[] reject-insert" cause is disproved: production's `attendance_proofs` matches the migration and both NOT NULL columns have defaults. "Source mislabel" not yet re-derived. |
| Store checkout and delivery | audited | 9 Dec 2026 | Six shipping regions priced, stock holds, webhooks and guest shipped/delivered emails work. Open: optional State/Province field; HitPay business name shows "Little Egypt Shop"; 5-in-1 page defaulted to the 2-set bundle. |
| Store and orders surface (post-LES removal) | audited | 14 Dec 2026 | P3: admin Orders "Store" filter still offered "Little Egypt Shop" with no order able to match it. Fixed 14 Dec (option removed). Price display clean: 5-in-1 MYR 39.00 in visible text and structured data, grid coherent, no duplicate cards. |
| AI credit spend paths (owner rule: never spend Lovable AI credits) | audited | 14 Dec 2026 | The payment moderation chat message called `ai.gateway.lovable.dev` whenever `LOVABLE_API_KEY` was set; removed 14 Dec, the message is now built locally (`paymentModerationMessage`). `runAnalysis` (receipt OCR/forensics behind `analyzeReceipt` / `analyzeDuitNowReceipt`) now requires `RECEIPT_AI_ANALYSIS_ENABLED` to be an explicit yes; default off, so the auto-firing path cannot reach the gateway. Eleven other files still read `LOVABLE_API_KEY` (receipt-free: recommendations, share copy, article autopilots, GSC hooks, hero generation, SEO insights, product import, plus the Lovable email routes that use the key for caller auth); listed for the owner, not touched. pg_cron checked 14 Dec: `ilwir-article-autopilot` (job 386, `*/15 * * * *`) is **inactive** - last run 13 Dec 01:00 UTC, 704 runs kept before that - so the article autopilots do not fire today. `ilwir-gsc-daily-snapshot` (job 62, `15 3 * * *`) and `ilwir-gsc-index-monitor` (job 364, `35 4 * * *`) are both active and both ran within the last day. Prod has never AI-analyzed a payment: 0 of 107 `payments` rows carry `receipt_ocr` or `receipt_analyzed_at`, last payment 9 Dec 2026. Whether the key is set in prod is unverified. Needs an owner decision. |
| Payments console (approve / reject / re-upload / block) and what a player sees when a receipt is refused | audited | 14 Dec 2026 | P2: the rejection reason never reaches the customer's order screen. `rejectManualPayment` stores the note in `payment_audit_logs.reason` (readable only by the session host or an admin) and puts it in a notification body; the order returns to `pending`, so `/orders` shows "Awaiting payment..." plus a receipt card saying "Payment failed... retry or contact support", with no reason. Approve path and sandbox-suppression of the notification are correct. **Fixed 14 Dec, served `c53748a7e`**: `payments.rejection_reason_code` (fixed set) + `rejection_customer_note`, written by `rejectManualPayment`, read from the payment by `getOrderReceiptStatus` and rendered on `/orders`; the notification now carries the customer sentence, not the internal note. Internal note and audit rows unchanged. |
| Notifications and email delivery | **not audited** | - | - |
| Prayer / Deen surface (JAKIM → MUIS → Diyanet → AlAdhan chain, session prayer card, mosque directory) | **not audited** | - | Known open item from 10 Dec: mosque directory mirrors failing. Code reviewed only, never exercised end to end. |
| Memberships (tiers, gifting, cancel, entitlement fence) | partially audited | undated | The bug lane deep-dived the entitlement fence on 14 Dec: deployed resolve/claim functions are ahead of main; the fence refuses every HitPay row because the V2 receipt ledger is empty. No live HitPay membership exists. |
| Admin surfaces beyond orders (analytics, articles, store settings, security) | not audited | - | - |
| MCP connector (tool surface) | not audited | - | - |
| XP, badges, streaks, leaderboards | not audited | - | - |
| Articles and blog surfaces | partially audited | 14 Dec 2026 | Sitemap/noindex/title/internal-link sweep; site-checks green. Content quality not audited. |
| Clubs, leagues, tournaments | not audited | - | - |
| Storefront removal (/littleegyptshop) | done | 14 Dec 2026 | Shipped bbab8a431: every LES path 404s, no redirect. Admin store filter cleaned the same day. |

## What a pass should record

The area, the date, the severity of each finding with its smallest safe fix, and whether it
was shipped or is waiting on the owner. A pass that found nothing is worth recording as such.
