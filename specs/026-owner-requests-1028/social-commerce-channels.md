# Social commerce channels — what each one needs, and what ILWIR already has

Spec 026 T082. Written 2026-10-28.

**Read this first.** The "Verified" column is literal. `YES` means an agent read the platform's own
page today and the row states only what that page said. `NO` means the requirement is our reading of
the channel from the product brief or from our own code — it is **not** a platform fact and must be
confirmed in the channel's own console before the owner plans around it. No cost figure in this table
is quoted from a platform page, because none was read; "cost" below means *what ILWIR must pay to
run the integration*, which for every channel here is zero beyond the platform's own ad spend.

## The matrix

| Channel | What it needs | Cost to ILWIR | What ILWIR already has | Owner step | Verified |
|---|---|---|---|---|---|
| **Google Merchant Center** | A product feed Google can fetch, with id, title, description, availability, price, link, image, brand, GTIN/MPN where they exist. | Free listings; ad spend only if running Shopping ads. | `/api/public/store-feed/google.xml` — public, read-only, ETag + Last-Modified. | Create the Merchant Center account, add the feed URL, fix any item disapprovals it reports. | **NO** — the feed exists and is tested; Google's current item requirements were not re-read. |
| **Meta catalog ads** (Feed + Advantage+ catalog ads in Reels/Stories) | Catalog feed + pixel events carrying `content_ids`/`contents` that match the feed's `id`, + a verified domain. | Ad spend only. | `/api/public/store-feed/meta.csv`; pixel now sends `content_ids`, `contents`, `content_type` (T081). Domain verification is not done. | Add the feed in Commerce Manager, verify the domain (meta tag, HTML file, or DNS TXT), confirm the catalog fetched today. | **YES for the pixel parameters** — Meta's reference marks `content_ids`/`contents` "Required for Advantage+ catalog ads" on ViewContent, AddToCart, Purchase (developers.facebook.com/docs/meta-pixel/reference). **YES for the three verification methods** (facebook.com/business/help/286768115176155). |
| **Meta Shops / in-post product tags** | A Meta Shop, which is only available in supported countries. | Ad spend only. | Nothing — no Shop. | Check Commerce Manager for Malaysia eligibility **before** planning around it. | **NO — deliberately not claimed.** The country list could not be read from here. Do not treat "Malaysia is unsupported" as a fact; it is unverified either way. |
| **TikTok Ads catalog** | A catalog feed TikTok Ads Manager can fetch, with the same identity fields as the other feeds. | Ad spend only. | `/api/public/store-feed/tiktok.csv` — same generator as the Google and Meta feeds. | Create the catalog in TikTok Ads Manager and point it at the feed. | **NO** — the feed exists; TikTok's current catalog spec was not re-read. |
| **TikTok Shop** (seller centre) | Bulk product upload through the seller's own `.xlsx` template (v5.0.2 create_product). Physical goods only. | Seller fees apply on sales; no integration cost. | Template at `src/assets/tiktok-shop/batchupload_template_v5.0.2.xlsx`. The exporter (T080) is **not built**. | Open TikTok Shop Seller Centre for Malaysia and confirm the account can sell the intended categories. | **NO** — "physical only" comes from the product brief, not from a page read today. |
| **Shopee / Lazada** | Bulk upload through each marketplace's own template. | Marketplace commission on sales. | Nothing. | Parked by the owner's priority order. | **NO** |
| **Pinterest catalog** | A CSV feed Pinterest can fetch on a schedule. | Ad spend only. | The Meta CSV is the closest shape; no Pinterest-specific feed exists. | Decide later; would need a fourth feed route. | **NO** |

## What this means in practice

1. **Three feeds already exist and are cheap to serve.** Google, Meta and TikTok all read the same
   `FeedItem` list through `src/lib/store-feed.server.ts`; adding a fourth channel is a new route plus
   a column mapping, not new data plumbing.
2. **Identity is the whole game.** A feed is only useful if the pixel and the catalog agree on the id.
   That was broken until T081: the pixel sent the GA4 `items` key, which Meta does not read. The
   parity is now pinned by `src/test/026-meta-pixel-feed-ids.test.ts`.
3. **TikTok Shop is the only channel that needs a file, not a URL.** Its template is physical-goods
   only and requires parcel weight and dimensions per row. ILWIR's product model has **no parcel
   weight or dimension fields**, so an exporter would refuse every row under its own rule. Either the
   product form gains those fields first, or the export stays a manual step.
4. **Nothing here needs a paid integration.** Every channel above consumes a public URL or a file.

## Owner decisions still open

- Whether to build parcel weight/dimensions into the product model (prerequisite for T080).
- Whether Malaysia is eligible for Meta Shops — only the owner can read Commerce Manager.
- Whether Shopee/Lazada stay parked after the TikTok work.
