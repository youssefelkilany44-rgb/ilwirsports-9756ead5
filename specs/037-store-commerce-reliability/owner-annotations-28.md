# Spec 037 — Canonical 28-owner-annotation stage ledger

**Single writer:** Integration Lead Agent 5, `feat/037-integration-ledger-28-20261124`; downstream agents submit code/evidence to their own isolated branches. This table is the authoritative *acceptance stage tracker*, not a claim that source-only changes have deployed.

**Sources:** [A01–A19 detailed immutable originals](owner-annotations-19.md); [A20–A28 detailed screenshot additions](owner-annotations-09-customer.md); [16 MCP families](mcp-capability-matrix.md); [18 original task workstreams](tasks.md). None may be silently deleted or renumbered.

**Evidence for ticking:** Implementation=exact diff; Focused=passing negative cases; Review=independent code/security opinion; Merge=actual main SHA; Deployment=Lovable exact import/deployment ID and live revision; Auth live=real role-based browser/DB/provider evidence; Owner=owner's acceptance receipt. An unfilled box means not proven, not necessarily not coded.

**Baseline (24 Nov 2026):** Original accepted **0/19**, new accepted **0/9**, overall **0/28**, fully accepted MCP **0/16**. Previous deploy-level partials are not whole-item acceptance. GitHub Actions failing before jobs due GitHub account billing restriction. No source/deployed SHA match for feature work.

## Acceptance matrix — original 19 and new nine

| ID | Requirement | Source | Focused | Independent review | Merged main | Lovable/live SHA | Auth live QA | Owner accepted | Record |
|---|---|---|---|---|---|---|---|---|---|
| A01 | Store admin navigation and information architecture | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A02 | Catalog In Sync banner | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A03 | Create Catalog Version | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A04 | One-Link Product Import | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A05 | Fetch and structured AI JSON input | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A06 | TikTok and Shopee XLSX exports | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A07 | Product listing and QA item protection | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A08 | New Product and full remote MCP product management | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A09 | Bundles and optional free gifts | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A10 | Duplicate product import pages | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A11 | Store Live View, map, and marketing signals | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A12 | Store Brain | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A13 | HitPay Vault, sandbox/live verification | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A14 | Domain Flexibility Matrix and payment rails | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A15 | Flex League transaction visible as physical Store order | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A16 | Order filtering and saved views | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A17 | Financial order totals and revenue accuracy | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A18 | Orders page redesign | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A19 | Order detail page by commerce category | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-19.md](owner-annotations-19.md) |
| A20 | Store header icons | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A21 | Digital library | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A22 | Customer Orders header and support | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A23 | Abandoned orders and savings presentation | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A24 | Wishlist | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A25 | Cart drawer and state synchronization | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A26 | Product personalization CTA | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A27 | Product taxonomy and category filtering | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |
| A28 | Localization consistency | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [ ] | [owner-annotations-09-customer.md](owner-annotations-09-customer.md) |

## Release evidence receipts
- Main SHA: `ceac735c9b2e71570bc150f8ac19d5258a59cde2` (pre-integration baseline, not new release).
- Lovable imported SHA: same baseline (provider query); deployment request for new A20–A28: **none**.
- Approved migration receipts: **none**. Never mark provider-backed finance/stock/digital entitlement accepted based on a row tick.
- Snapshot QA: Ego Lite public /store produced localized category duplicates (A27/A28), My orders/Wishlist/Cart visible for guest, My library not in guest header. Authenticated state unknown.
- Required release policy: compare exact source and required checks, run pre-push, security review, provider build, controlled migrations, signed-in guest and backend validation; repository branch protection read endpoint returned 403 to integration, so no bypass/disable approved.
- Source queue: PRs #177 #181 #180 #184 #183 #182 (dependencies and conflicts documented in Agent 5 integration report). Unreviewed drafts do not advance this ledger.

## Acceptance counters
- Original (A01–A19) LIVE_ACCEPTED: **0/19**.
- New (A20–A28) LIVE_ACCEPTED: **0/9**.
- Overall: **0/28**.
- Connected 16 MCP families full acceptance: **0/16**.
