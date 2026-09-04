# Spec 009 W0 runtime inventory

Domain: store
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.store.analytics.tsx | /admin/store/analytics | A | Store analytics / KPI metrics / Revenue & order trends | Date range dropdown / Export CSV / Metric tabs | runtime open; final=/admin/store/analytics; console=0; failed=0 |
| admin.store.audit-events.$productId.tsx | /admin/store/audit-events/__a3_missing__ | A | Product audit events / Lifecycle timeline | Filter by event type / Search / Back link | runtime open; final=/admin/store/audit-events/__a3_missing__; console=0; failed=0 |
| admin.store.audit-trail.tsx | /admin/store/audit-trail | A | Product audit trail / Actor & action event cards | Actor dropdown / Action filter / Date range / Search | runtime open; final=/admin/store/audit-trail; console=0; failed=0 |
| admin.store.audit.tsx | /admin/store/audit | A | General Store Audit Log / Diff inspector / Metadata | Search / Action filter / Date range / Version diff modal | runtime open; final=/admin/store/audit; console=0; failed=0 |
| admin.store.boosts.tsx | /admin/store/boosts | A | XP Boosts & Promotional Multipliers / Active boosts | Create boost / Edit modal / Toggle status / Search | runtime open; final=/admin/store/boosts; console=0; failed=0 |
| admin.store.brain.tsx | /admin/store/brain | A | Store Brain Intelligence / Demand signals / AI merchandiser | Re-analyze / Dismiss recommendation / Signal filter | runtime open; final=/admin/store/brain; console=0; failed=0 |
| admin.store.collections.tsx | /admin/store/collections | A | Collections management / Collection cards / Product counts | Create collection / Edit dialog / Delete / Upload image | runtime open; final=/admin/store/collections; console=0; failed=0 |
| admin.store.feed-diff.tsx | /admin/store/feed-diff | A | Feed vs Storefront diff / Discrepancy counter | Run feed diff / Sync feed / Filter discrepancies | runtime open; final=/admin/store/feed-diff; console=0; failed=0 |
| admin.store.homepage.tsx | /admin/store/homepage | A | Homepage builder / Section list / Preview cards | Add section / Section type / Reorder / Delete section | runtime open; final=/admin/store/homepage; console=0; failed=0 |
| admin.store.jsonld-check.tsx | /admin/store/jsonld-check | A | JSON-LD schema validator / Schema.org tree | Product slug selector / Validate schema / Copy JSON-LD | runtime open; final=/admin/store/jsonld-check; console=0; failed=0 |
| admin.store.mcp-audit.tsx | /admin/store/mcp-audit | A | MCP tool invocations audit / Latency & parameter log | Tool filter / Actor filter / Search / Date range | runtime open; final=/admin/store/mcp-audit; console=0; failed=0 |
| admin.store.mcp-control.tsx | /admin/store/mcp-control | A | MCP Control Tower / Tool health / Circuit breaker | Tool toggle / Reset circuit breaker / Refresh health | runtime open; final=/admin/store/mcp-control; console=0; failed=0 |
| admin.store.offers.tsx | /admin/store/offers | A | AOV boosters & store offers / Bundles & cross-sells | Create offer / Edit modal / Toggle active / Delete | runtime open; final=/admin/store/offers; console=0; failed=0 |
| admin.store.pdp-check.tsx | /admin/store/pdp-check | A | Mobile PDP layout checklist / Viewport simulator | Product selector / Viewport presets / Re-check | runtime open; final=/admin/store/pdp-check; console=0; failed=0 |
| admin.store.preview.cart.tsx | /admin/store/preview/cart | A | Store preview cart shell / Sandbox iframe | Device viewport toggle / Staging-live toggle | runtime open; final=/admin/store/preview/cart; console=0; failed=0 |
| admin.store.preview.checkout.tsx | /admin/store/preview/checkout | A | Store preview checkout shell | Device mode toggle / Reload preview | runtime open; final=/admin/store/preview/checkout; console=0; failed=0 |
| admin.store.preview.index.tsx | /admin/store/preview/ | A | Store preview index shell | Responsive preview controls | runtime open; final=/admin/store/preview/; console=0; failed=0 |
| admin.store.preview.order.$id.tsx | /admin/store/preview/order/__a3_missing__ | A | Store preview order detail / Packing slip view | Print packing slip / Back to preview link | runtime open; final=/admin/store/preview/order/__a3_missing__; console=0; failed=0 |
| admin.store.preview.product.$slug.tsx | /admin/store/preview/product/__a3_missing__ | A | Store preview product PDP shell | Variant selector preview / Quantity preview | runtime open; final=/admin/store/preview/product/__a3_missing__; console=0; failed=0 |
| admin.store.preview.tsx | /admin/store/preview | A | Store staging & preview console / Version switcher | Version dropdown / Viewport size / Refresh iframe | runtime open; final=/admin/store/preview; console=0; failed=0 |
| admin.store.products.tsx | /admin/store/products | A | Products catalog table / Image thumbnails / Inventory | Add product / Edit dialog / Delete / Filter category | runtime open; final=/admin/store/products; console=0; failed=0 |
| admin.store.settings.tsx | /admin/store/settings | A | Store settings / Payment rails / Shipping / Feeds | Save settings / Copy URL / Regenerate feed / Toggle rails | runtime open; final=/admin/store/settings; console=0; failed=0 |
| admin.store.tsx | /admin/store | A | Store overview shell / Tab groups / Staging bar | Deploy live / Preview rollback / Tab links / Schedule | runtime open; final=/admin/store; console=0; failed=0 |
| admin.store.versions.tsx | /admin/store/versions | A | Version history & rollback surface / Diff viewer | Rollback to version / Compare versions / View diff | runtime open; final=/admin/store/versions; console=0; failed=0 |
| admin.store.wishlist.tsx | /admin/store/wishlist | A | Wishlist telemetry & alerts / Most saved leaderboard | Date range filter / Export report / Search products | runtime open; final=/admin/store/wishlist; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.
