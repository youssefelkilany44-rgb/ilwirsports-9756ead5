# Spec 037 — Actual REA public-commerce benchmark (23 Nov 2026 MYT)

This is a **read-only REA Playwright capture**, not a claim of paid checkout, Shopify admin access, finished UI parity, or a privileged reverse-engineering scan. The capture files are stored outside the repository in `%TEMP%/ilwir-spec037-rea-20261123` on the authorized Windows machine. Every browser was launched headless in a separate temporary profile and closed by the REA provider. No cookies, private accounts, payment actions, or network response bodies were retained.

| Evidence ID | Public URL / viewport | Verified observation |
|---|---|---|
| `ev_5216f4679bda3595f437dc8dc96d153cc40a7467db139e7e69843059e542094d` | `https://showcase.fulldev.studio/shop/`, 1280 × 720 | Headless Shopify demo accessible page with an explicit collection navigation (Shop all, Apparel, Bags & Carry, Desk & Home, Drinkware), theme switch and cart button. DOM and accessibility captured |
| `ev_f6cb8838362deb4a8fc9f277c626160d0cd6eb1bfdedcf8caaee52f6aeb2c8a9` | `https://ilwirsports.app/store`, 1280 × 720 | ILWIR store accessible page with search, category buttons, cart, wishlist, rewards and Obsidian featured preorder. DOM and accessibility captured |
| `ev_199a8751fbde738d5033d6cb8a32ff64f17a9ec38d95a697e6d4c3b4f58ac583` | `https://showcase.fulldev.studio/shop/collections/apparel`, 375 × 812 | Mobile collection accessibility includes visible sorting combobox and three product links with prices, including sale/compare pricing. Accessibility and URL captured |
| `ev_1c4e4045597b4c872d825c9efa9d5edb1f18fa5d257ef920b8cf6e3944e7c2f6` | `https://ilwirsports.app/product/ilwir-obsidian-energy`, 375 × 812, 1.3-second settle | Direct product page accessibility shows `status "Loading the drop…"`, not the product CTA. **Observation only**: asynchronous loading may still complete later |
| `ev_5d05646dd3115efdd494300cac220c7615fd987608a25b4c2662edc255aba1d0` | Same direct product URL at 375 × 812, 5-second settle | Still reports `Loading the drop…`. Requires longer-duration direct-route check and console/network diagnosis before claiming a persistent regression |
| `ev_27a7e286e2a576a38c6afe841644ce389287fa25fa00e61f3955f0cad22f7087` | Same direct product URL at 375 × 812, 15-second settle | Product heading, three package choices, sizes, customization and details render. **Slow initial direct entry, not a permanently failed PDP**. Time-to-usable-CTA remains an unaccepted performance metric |

**REA executable used:** `rea@6.5.0` on LAPTOP-DMGQCTTO, `capture-browser-scenario`. The installed build differs from the latest online documentation: it has no separate `validate-browser-scenario` command and rejects `command_timeout_ms`. PowerShell default UTF-8 BOM also violates REA's strict JSON parser; fixed by writing the scenario with `System.Text.UTF8Encoding(false)`. These are actual observed tool constraints, not implementation issues.

## Comparison → ILWIR work items

1. Product discovery: Shopify demo exposes category collection links; ILWIR exposes a search box, multilingual category filters, cart, wishlist and rewards. **No conclusion of missing functionality** from this difference. Check shopper search-to-PDP and compare count/filter state by browser actions.
2. Product purchase page readiness: ILWIR's direct Obsidian URL showed a loading status in the short REA captures, whereas a separate existing real-browser test previously reached its CTA via **in-app** navigation. Test direct refresh/new tab vs in-app navigation at 375px and 1280px, including network errors and recovery; don't infer a product defect from a bounded capture alone.
3. Mobile collection sorting: Shopify demo has an explicit sorting combobox. Verify ILWIR product discovery sort behavior against intended catalog, including one-product and zero-result states. Don't add a cosmetic control without real catalog authority.
4. Checkout/payment and admin analytics: Neither public REA capture authenticated an admin nor initiated a payment. Verify real store/finance via repository source, read-only production SQL, authorized sandbox fixtures, and role-controlled browser acceptance.

## Concurrent source-level defect: MCP revenue semantics

`src/lib/store-order-ops.server.ts:storeSalesReport` previously selected paid/packed/shipped/delivered `orders` and excluded `free` but **not `sandbox`**, so staff/MCP sales could count test charges as live. It also included competition entitlement-only orders in by-day merchandise revenue. Read-only production aggregate from this checkpoint showed 22 paid sandbox, 2 shipped sandbox, 2 delivered sandbox, and **zero paid live orders**; these are data observations, not a captured payment-provider receipt.

Scoped correction branch `fix/037-mcp-live-revenue-truth-20261123` shares the existing admin analytics mode predicate, requires positive merchandise `order_items`, and refuses to present a cap-truncated result as complete. It does **not** purport to prove provider capture on legacy payment_mode=null orders; full ledger reconciliation remains separate. One unrelated existing `host_remove_player` test fails in the wider harness; do not mark all tests green.

Official technique reference: https://github.com/morluto/rea/blob/main/docs/guides/web/browser-scenario-contract.md
