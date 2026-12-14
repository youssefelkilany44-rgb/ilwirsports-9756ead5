# App audit ledger

The record of which areas of ILWIR Sports have been audited, when, and what came out of
each pass. Read this before picking the next batch. Update it at the end of every audit run.

Dates are Asia/Kuala_Lumpur. "Undated" means the pass is known to have happened (it is in a
report or a memory note) but no date survived; it is not an invented date.

## Areas

| Area | State | Last pass | Outcome |
| --- | --- | --- | --- |
| Sessions: lifecycle, attendance, payments display, QR, roster, chat | audited (scanner batch 1) | 8 Dec 2026 | P1 jsonb/text[] reject-insert in `checkin_with_rotating_code`; P2 manual-entry preview mismatch; P3 source mislabel. All three awaiting owner go-ahead. |
| Store checkout and delivery | audited | 9 Dec 2026 | Six shipping regions priced, stock holds, webhooks and guest shipped/delivered emails work. Open: optional State/Province field; HitPay business name shows "Little Egypt Shop"; 5-in-1 page defaulted to the 2-set bundle. |
| Store and orders surface (post-LES removal) | audited | 14 Dec 2026 | P3: admin Orders "Store" filter still offered "Little Egypt Shop" with no order able to match it. Fixed 14 Dec (option removed). Price display clean: 5-in-1 MYR 39.00 in visible text and structured data, grid coherent, no duplicate cards. |
| Payments console (approve / reject / re-upload / block) and what a player sees when a receipt is refused | **not audited** | - | Next batch. |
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
