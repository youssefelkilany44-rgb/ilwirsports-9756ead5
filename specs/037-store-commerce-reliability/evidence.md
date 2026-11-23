# Spec 037 — Evidence receipts

2026-11-23 MYT. This is read-only production inspection and local focused test proof; not payment acceptance or new source deployed.

## Release and tool identity
- GitHub `origin/main` 7c029872a3f834b4b6ab0e400e443dcccce22b47 when isolated 037 branch was created.
- Lovable project latest_commit_sha matched that SHA. Public `https://ilwirsports.app/` HTTP 200, deployment header psr2.10dfd15e-ca36-4974-a407-6c990b347d46... (R266).
- Windows device LAPTOP-DMGQCTTO online. Older root repo master stale; only isolated 037 worktree modified.
- Installed `specify --version` 0.16.4. Do not silently upgrade.
- Connected ILWIR store MCP read operations (overview, operations health, orders, channel-feed) returned generic internal failures. Lovable database enabled (Supabase), SELECT only; no write.

## Physical inventory: direct SQL + source mapping
- `SELECT COUNT(*),SUM(stock),SUM(reserved) FROM product_variants`: 54 variants, 5,000,190 stock, 0 reserved.
- Five virtual items — 3 XP power-ups and 2 QA digital downloads — each have stock 1,000,000. Source `src/lib/store-inventory-summary.functions.ts` previously summed all stock with no `product_kind` gate.
- Physical SKU stock: 145 archived + 45 draft + 0 active published = **190 physical units on hand**, excluding virtual placeholders. These 190 units are not all live sellable. Active Obsidian 30 variants are each 0, reserved 0.
- New local read-only fix: select `product_kind,status`, summarize only `physical` for on-hand, `liveAvailable` for active published physical less held, and low-stock warnings only live physical. Admin labels revised to avoid equating warehouse on-hand with sellable. No stock mutation.
- `src/test/store-inventory-summary.test.ts`: 8/8 tests passed on isolated 037 source. Local Vitest stdout `spec037-inventory-test.log`. First test attempt failed before tests from unrelated missing addon in stale node_modules; resolved with read-only node_modules junction to R266 dependency tree; no package install.

## Commerce/finance
- Order `#62128B1B`: paid RM60, `payment_mode=sandbox`, `order_items=0`, `order_entitlements.kind=flex_entry,state=fulfilled` and league/season ids present, `payments.provider=hitpay,status=succeeded`. Does not prove real production charge.
- `orders` payment_mode/status overview: 22 paid sandbox, 0 paid live in this checked table. Other payment stores/providers may exist; don't claim no live transactions at all.
- 5 inspected discount codes: 4 published (ILWIR10, TSTBOT10, VIP-BQASEE, VIP-RUEL05), 1 draft (WBV4MCP10), recorded uses 0. No checkout redemption run.
- `shipping_rates` read: MY 0; SG/ID/TH RM20; BN RM28; INTL RM50, no free threshold. Config read != checkout or provider acceptance.

## Publishing and tools
- `Deploy live` in `src/routes/admin.store.tsx` invokes `deployStoreLive` → `deploy_store_live` RPC, snapshotting/promoting staged drafts. `admin.store.versions.tsx` is current history/rollback; removing header button without replacement strands drafts. 6 active published, 2 drafts in production.
- Shopify official docs: separate physical/digital fulfillment, code/automatic discount classes, order/fulfillment fields. Google Merchant API replaced deprecated Content API for Shopping. REA remains research candidate, not installed/executed.
- NEXT: validate TypeScript and protected guard; re-fetch origin/main; commit 037 source and evidence, non-force push and exact deployment; real Chrome acceptance. Do not label live before source + provider proof.

## Inventory source gate (2026-11-23 MYT)
- Focused Vitest `src/test/store-inventory-summary.test.ts`: 8/8 pass, `FOCUSED_EXIT 0`. Initial bootstrap failed due to stale root node_modules; repaired only isolated junction to approved R266 worktree dependencies.
- Full `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` with `NODE_OPTIONS=--max-old-space-size=8192`: `TS_EXIT 0`, runtime 331.09 seconds.
- `git diff --cached --check` passed; `node scripts/review-diff.cjs`: 11 scoped files, 0 blocking, 0 non-blocking findings. This is not an independent context reviewer or production acceptance.
- Pending: full protected pre-push guard, GitHub merge/push, Lovable source and deployment proofs, live admin KPI acceptance. No business-data writes.

## 2026-11-23 08:10–08:14 MYT release and continuation
- `git push origin HEAD:main` returned exit 0 and advanced main `7c029872a..2aa7bc1de` with built-in guard `PRE-PUSH GUARD: OK`. GitHub commit fetch and Lovable latest source both equal `2aa7bc1de561f9568795a7e8e531f25dd5e49b55`.
- Lovable deployment request `f336b451-5a64-4542-8eb5-42e7b1947997`; the **custom domain** `https://ilwirsports.app/` later returned HTTP 200 and `x-deployment-id: psr2.f336b451-...`. This proves exact R037-01 source live, not authenticated admin KPI content.
- Headless real Chrome smoke of **new** deployment at widths 320, 375, 493, 1280: `/store` HTTP 200, document element scroll width equals viewport, no pageerror events; storefront content at 375 includes Obsidian drop, digital XP cards and product links. No real cart or charge performed.
- Production read-only SQL after deploy: `physical_on_hand=190, physical_reserved=0, live_physical_available=0`; 30 active published Obsidian size/package variants remain 0 stock each. Product is `preorder=true`: distinguish accepting preorder from on-hand stock. Authenticated admin visual acceptance remains BLOCKED (no browser auth connection available in this session).
- 037-06 local UX: persistent `Deploy live` CTA removed, version publishing still explicitly reachable only for deploy-authorized staff from `/admin/store/versions` when drafts exist, old server `deploy_store_live` and rollback untouched; new modal explains all drafts. 5/5 focused tests pass, plus 8/8 prior inventory tests (13/13 combined). **Not merged/deployed**.
- Source taxonomy SQL: `order_items` 89 lines across 82 orders: 68 physical lines, 18 power_up, 3 digital_download; none missing variant_id. There are 30 entitlement-only orders (no merchandise line), including 12 with paid/shipped/delivered statuses. Existing packing UI driven by order status rather than physical line presence. 037-02 P0 requires server-side guard review.
- Spec Kit managed integration status missing 7 and modified 9 files; no automatic upgrade performed.
