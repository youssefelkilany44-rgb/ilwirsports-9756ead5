# Public Catalogue Boundary - Root Decision

Status: SQL boundary implemented and fixture-verified; release acceptance incomplete.
Decided 2026-09-07, implemented 2026-09-07 by the root architect.

Implementation: `supabase/migrations/20260907040000_products_public_read_anon.sql`
(rewritten in place - it had never been applied, and leaving the unsafe raw-table
policy in the tree was itself the risk). Public reads go through
`src/lib/store-public-catalogue.server.ts`.

Evidence: `node scripts/verify-commerce-migrations.mjs --release-precheck` ->
35 PASS / 0 FAIL after root added nested-array and malformed-metadata controls.
The nested-array control failed before the root fix: private objects inside
benefits, seo_keywords and size-chart cells were forwarded. Arrays now require
string elements; chart rows require string/number cells. Invalid containers are
omitted, and non-object metadata becomes an empty public object without changing
the private stored value. Pre-existing raw column grants were seeded and denied
for both anon and authenticated after the migration.
Both halves were mutation-tested: forwarding raw `metadata` through the view
re-fails the gate, and leaving anon holding `products` re-fails the gate.
Prior unit count below is historical; see AGENT_RESUME_GUIDE.md for this integration's gates.

DEVIATION FROM THIS DECISION, deliberate: children are NOT fetched as PostgREST
embeds on the public path. The decision said to validate view FK embeds after a
schema reload; that validation needs a live PostgREST and cannot be run here,
and its failure mode is a 200 response with an empty product array - the exact
silent-empty failure this whole document exists to end. The public reader issues
explicit child queries by product_id instead and THROWS on error, so no
inference has to be trusted. `store_public_products.id` and the children's
`product_id` are retained. Embeds remain UNVERIFIED until tested against real
PostgREST; retained keys alone do not prove relationship discovery.

STILL UNPROVEN: everything requiring a deployed environment - real PostgREST
responses, list/PDP/SEO/feed rendering, and the browser acceptance run. Local
SQL and unit evidence is not production proof, and this migration is not
authorized to apply on the strength of it.

## Database Architecture

Keep `public.products` and all raw metadata unchanged as the private/admin model.
Add `public.store_public_products`, a read-only `security_barrier` view with
explicit columns and explicit live/public predicates. The view is owned by the
migration owner and intentionally uses owner evaluation with its own strict row
filter; a plain owner view without that filter is forbidden. Do not use
`security_invoker` against a table denied to the caller. No `USING (true)` policy.

The view selects only active, published, non-archived, non-revision rows whose
publish_at is null or elapsed, and whose catalog_visible is true or product_kind
is power_up. Apply the same parent-public predicate to exposed child media,
variants and packages; no independently accessible draft child rows.

Public columns are explicitly: id, slug, title, description, price_cents,
compare_at_price_cents, currency, club_id, is_active, status, publish_at, preorder,
drop_at, sort, collection_id, spin_frames, early_access_until, upsell_product_id,
video_url, video_poster_url, unlock_level, faq, pillars, primary_media,
video_aspect, video_width, video_height, product_kind, catalog_visible,
thumb_url, created_at, updated_at, plus SANITIZED metadata. No version_id,
draft_of, archived_at or automatic future-column inclusion in the response.

Sanitized metadata is constructed in SQL from an allowlist, not subtracting
known-private keys. Allowed keys: benefits, limited, seo_title, seo_description,
seo_keywords, product_type, category, identifier_exists, gtin, mpn, campaign,
material, size_system, size_type, shipping, and a validated size_chart. For power_up, construct only multiplier and
duration_hours, not the entire nested object. Validate types; unknown keys are
omitted at every nested level. Preserve raw importer provenance/trace/image
rights and all future admin keys in products.metadata, never in this view.

Revoke raw products SELECT from anon and ordinary authenticated, including
existing column grants and any PUBLIC grants. Grant only SELECT on the public
view to those roles; no writes. Keep full service_role access. Admin reads must
pass the existing server-side staff authorization before using the server-only
service client; admin status is not an excuse to give all authenticated users
table privileges. Inventory and convert admin consumers before revoking grants.
No browser service key and no new unauthenticated privileged read RPC.

Public list/PDP/SEO/feed/sitemap readers use the view and explicit projections.
Remove wildcard products/variants/media projections from these paths. Keep
administrative preview and importer reads on the authorized private model.
Retain product and relationship key columns so PostgREST can infer view FK
embeds; execute actual list/PDP embeds after schema reload before accepting this
design. Do not silently replace a failed embed with an empty product array.

## Acceptance Gate

Run migration 4 transactionally after migrations 1-3 in a disposable full-schema
PostgreSQL/PostgREST environment. Assert anon and ordinary authenticated can
read expected public IDs and safe metadata but cannot SELECT raw private data,
draft/revision/future/hidden rows, or write any public catalogue object. Assert
service and server-authorized admin retain complete raw metadata. Validate
list/PDP/SEO/feed and nested media/variant/package embeds with real requests.
Positive public rows and private sentinel rows must both exist: no empty-set
or role-misconfiguration pass. Run the existing release-precheck without skips.

The strengthened Muse probes must fail on missing product links, missing MYR
prices, failed PDP navigation, API/runtime errors and mobile horizontal overflow.
Compile/discovery is not browser acceptance. No migration/deploy authorization
is implied by this decision or by a source test.

## Smallest Remaining Blocker

CLOSED in source, 2026-09-07. Migration 4 no longer contains the raw-table
policy; it publishes the views and revokes the tables, and the release-precheck
passes with the assertions strengthened rather than relaxed.

Release acceptance is still engineering work: full-schema/PostgREST validation,
authorized admin persistence, public list/PDP/SEO/feed responses, browser probes
and separate-session concurrency remain unverified. Do not infer readiness to
apply or publish from this fixture. The canonical ordered action is maintained
only in supabase/migrations/APPLY-ORDER-VERIFIED.md, including its preflight stop.
