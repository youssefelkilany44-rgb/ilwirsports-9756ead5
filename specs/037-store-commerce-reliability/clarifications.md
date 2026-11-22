# Spec 037 — Clarification log

Owner screenshots and text are authoritative requirements; implementation scope choices below are evidence-based, with unresolved financial questions kept open.

| Question | Current resolution | Evidence / next proof |
|---|---|---|
| Remove persistent Deploy live button? | Yes, as an eventual UI redesign, but **retain a contextual explicit release action and rollback** before removing its only existing invocation. Do not auto-publish all staged drafts. | Current button invokes all-draft `deploy_store_live` RPC; 2 draft rows exist |
| What is 'Staging · changes ready'? | It means staged catalog draft(s) exist, not a GitHub/Lovable source deployment. Current live catalog serves the last promoted store snapshot. | `src/routes/admin.store.tsx`, `store-admin.functions.ts` |
| Why 5,000,190 physical stock? | The sum includes five nonphysical digital/XP placeholders of 1,000,000 each. Implement a typed read-path fix. | SQL + `summarizeInventory` |
| Should all 30 Obsidian variants be 30? | Owner stated desired quantity 30 each. Not applied until reconciled through role-safe store MCP with inventory audit and confirmation. | Source production stock 0 and reserved 0 for each |
| Does Flex League belong in physical Orders? | No for fulfillment. Preserve financial ledger record but show competition entitlement in separate staff workflow and block packing/shipping. | Sandbox #62128B1B has fulfilled flex_entry, no order items |
| Is HitPay LIVE fully working? | Unknown; a UI LIVE badge is only config. Must verify endpoint/key pairing, webhook HMAC, idempotency and sandbox tests, with no real charges. | Production order sample is sandbox |
| Are promo codes working? | Configured (4 published, 1 draft); acceptance at checkout and server quote not yet proved. | SQL discount_codes; awaiting quote tests |
| Are the 258 funnel views stalled? | Unknown: check event timestamps, segmentation and defined window before claiming broken; no synthetic live feed. | Screenshot only |
| Can REA/PagePilot/Firecrawl be installed immediately? | Research candidates only; perform license/auth/SSRF/cost review, use the existing import pipeline and open APIs first. | External docs and current repo |
| Does Shopify Dark Commerce mean copy Shopify? | No. Apply restrained spacing/contrast and commerce principles, preserve original ILWIR brand, assets and five pillars. | User-uploaded design reference |
| Spec Kit CLI upgrade? | Defer. `specify 0.16.4`, integration status ERROR: 7 missing and 9 modified managed files. Review diff/upgrade plan before touching customized templates. | Read-only `specify self check`, `specify integration status` 2026-11-23 |

Unresolved authority decisions: physical inventory 30×30, new free-gift policies/stock reservation, consent for marketing attribution, future production payment mode and merchant feed push. No unapproved live writes.
