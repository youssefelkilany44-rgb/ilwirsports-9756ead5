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

## Spec 037-02 competition entitlement-only order protection — local (2026-11-23 MYT)
- Production **read-only** SQL: 82 orders with product line items, 30 with competition entitlements but no product items, 0 mixed, 19 unclassified. Among entitlement-only are 11 sandbox paid, 1 sandbox shipped and 18 abandoned (17 sandbox, 1 live). Two historical paid orders have neither product items nor entitlements; preserve as manual-reconciliation candidates. Order #62128B1B is sandbox paid MYR60 with fulfilled flex_entry entitlement and zero order_items; no business-data mutation made.
- Local isolated branch `fix/037-entitlement-only-order` uses `src/lib/store/order-business-domain.ts` pure taxonomy and `src/lib/store/order-entitlement-fulfilment.server.ts` read-only guard. Admin list and detail retain competition receipts for audit but suppress packing, manufacturing, shipping, parcel stepper and quick-action while showing the entitlement state and competition link. Server-side guards block production lock, packing/ship/deliver and courier writes on entitlement-only records across admin and MCP previews; do not block cancel/refund/unlock or ambiguous legacy physical orders.
- Focused regression selection: 6 files, **30/30 tests pass**, including prior 021-refunded-bypass, 022-admin-shipment, 022-MCP-shipment, 037 guard, 037 business-domain, 037 UI/source contract. Full `tsc --noEmit` with 8GB heap returned **TSC_EXIT 0**. Diff review reported zero findings before all new files were staged; review must be repeated after staging.
- Second-model review attempts: Claude CLI failed with expired OAuth; Gemini CLI settings JSON parse failed due to BOM; bounded read-only Codex CLI review from Windows TEMP was attempted and verdict pending. Do not report independent signoff until explicit findings obtained. No Git push or Lovable deployment made for 037-02 as of this line.
- 037-06 release: GitHub main and Lovable source exact commit `53d830ac5`, Lovable deployment request `eec4a56d-f3c4-41b8-ba56-7be9b90f39cf` accepted/pending. 36 production custom-domain header checks up to 08:31:07 MYT still served previous deployed ID `f336b451...`. Do not mark 037-06 DEPLOY_VERIFIED or make duplicate publish requests without new evidence.

## 2026-11-23 Independent security reviews — R2 not approved
- First independent bounded Codex review (read-only TEMP prompt, exit 0) found: (HIGH) TOCTOU between order entitlement read and parcel mutation; (HIGH) treating any line item as physical could permit digital/fee mixed competition shipments; (MEDIUM) suppressing store actions also hid refund/recovery routes. Claude Code failed with expired OAuth; Gemini CLI malformed BOM settings; no source files altered by reviewers.
- R2 local remediation: preflight now reads entitlements regardless of line count, verifies physical product_kind for mixed orders; admin mix domain requires manual competition review. Detail provides dedicated competition ops and payment/refund links and authorized incorrect-lock removal. Additive SQL trigger in `supabase/migrations/20261123003000_spec037_competition_physical_guard.sql` guards orders physical updates plus child-row entitlement inserts/moves and last physical-line removal. No live migration executed.
- 39/39 focused tests passed including 7 PGlite PostgreSQL tests, also re-passed 7/7 after changing child locks to FOR NO KEY UPDATE and covering `UPDATE OF order_id`. These are disposable-db tests, not real production write/role or concurrent DB tests.
- Second independent Codex security review (read-only TEMP prompt, exit 0) still found HIGH: current SQL guard could be bypassed if products.product_kind or product_variants.product_id changes under other write paths; entitlement reassignment trigger was initially INSERT-only (subsequently patched for UPDATE OF order_id); HIGH: REPEATABLE READ could observe stale snapshots while row locks serialize; MEDIUM: parent lock upgrade deadlock under FK KEY SHARE (subsequently changed to FOR NO KEY UPDATE); MEDIUM: historical cleanup/last line removal overly broad and partially unresolved. Reviewer did not have full UI/permissions context, so could not confirm reversal authorization. Existing application `refuseKindChangeIfOrdered` blocks some product-kind edits through admin, but not yet an independently proven DB-wide invariant.
- **RELEASE BLOCKED**: no production SQL trigger or new 037-02 source approved; require isolation-specific fail-closed guards, product/variant reclassification protection, regression and concurrent PostgreSQL/role acceptance, then independent reviewer and protected gate. Do not treat 39/39 focused tests as reviewer approval. Historical data, payments and inventory remain unchanged.
