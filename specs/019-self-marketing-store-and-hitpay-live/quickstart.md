# Quickstart / Phase D v5 cases — Spec 018 + 019

## Step 0
- `/version.json` SHA must equal the pushed SHA. Otherwise every case is BLOCKED-ON-PUBLISH.
- `/admin/payments-health` shows mode SANDBOX, sandbox key/salt/webhook salt configured, and no shared-vars warning.

## Store via MCP (each: dry-run → confirm → app UI at 375px + 1440px → DB row → audit row)
| # | MCP instruction | Expected |
|---|---|---|
| S1 | "Add a free digital download: ILWIR Futsal Drills PDF" | Draft has kind=digital_download, billing=free. Asks for the file → attach → publish. PDP shows "Free". Claim → entitlement → signed download works |
| S2 | "Add a RM29 digital download" | Paid via HitPay sandbox → entitlement → download. Receipt has Subtotal/Discount/Shipping lines |
| S3 | "Add a jersey RM119, sizes XS–6XL, stock 10 each" | Variants created. Cart → HitPay → order paid → fulfilment status → tracking email |
| S4 | "Add a free sticker claim (physical)" | Claim requires an address. Order shows as free claim |
| S5 | "Add an external partner link" | https only. PDP links out, with no add-to-cart |
| S6 | "Add a 2× XP boost for 24h, free" | Claim → boost active immediately (FR-019-03) |
| S7 | "Add a subscription product" | Refused with the memberships guidance message |
| S8 | Publish S1 | SEO fields filled; article published, linked by product_id and in the sitemap; JSON-LD valid (Rich Results test); `/llms.txt` lists it; launch push + email sent once to opted-in QA accounts |
| S9 | Republish S1 | No second launch |
| S10 | Unpublish S1 | Product hidden; article set to draft and gone from the sitemap and `/llms.txt` |
| S11 | Edit the article via MCP, then unpublish/republish | Edited article (auto=false) keeps the owner's text and is not re-generated |
| S12 | `admin_send_promo_campaign` | Row inserted into push_campaigns, sent by cron within 1 min |
| S13 | Abandon a cart (QA account) | Recovery email arrives after the documented delay |

## HitPay
- **H1:** sandbox refund of order `26ba7c6d` from Admin completes with a provider_ref (the old row was reconciled to failed and is retried via the CAS).
- **H2:** a club fee, entry and Flex payment requests carry expiry, and the order row has payment_mode at insert.
- **H3: owner live flip** (after all of the above pass), following `evidence/store-first/spec019-recon-hitpay-live.md` steps 2–13:
  - move the shared vars to `HITPAY_SANDBOX_*`;
  - set `HITPAY_LIVE_API_KEY`, `HITPAY_LIVE_SALT` and `HITPAY_LIVE_WEBHOOK_SALT`;
  - health shows live configured;
  - set `HITPAY_MODE=live` and Publish;
  - RM1 live buy → webhook 200 → refund;
  - live Plus monthly → cancel → confirm in the live dashboard.
- **Rollback:** `HITPAY_MODE=sandbox` + Publish. Live subscriptions stay cancellable because the mode is stored per record.
