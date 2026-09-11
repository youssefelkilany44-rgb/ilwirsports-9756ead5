# ILWIR SPORTS - Architecture Invariants

This file records contracts that implementation and QA must preserve. A contract
is not runtime proof until the relevant boundary is exercised and its effect is
observed.

## Source and release

1. GitHub `main` is the coding source of truth.
2. Lovable may consume or publish the source, but a matching source SHA is not a
   deployment proof.
3. Every release claim names the exact SHA, environment, command or request, and
   observed result.
4. Dirty user worktrees and unknown branches are preserved until their ownership
   and unique changes are classified.

## Money and payment

1. Browser totals, membership flags, discounts, and inventory claims are never
   authoritative for a write.
2. Server quote computation is the authority for checkout amount and currency.
3. HitPay callbacks require signature, amount, currency, and order binding checks.
4. Provider events, returns, retries, and duplicate clicks are idempotent.
5. Payment state cannot become success without provider evidence.
6. Refunds use an idempotent ledger and restore inventory exactly once.
7. Sandbox proof cannot be promoted to live readiness without owner-authorized
   live credential and provider evidence.

## Public catalogue and admin store

1. Public catalogue reads use explicit public views and explicit column lists.
2. Raw private product, importer, provenance, supplier, and admin fields are not
   exposed to anonymous or ordinary authenticated clients.
3. Draft, inactive, and non-catalog-visible products cannot appear in public list,
   product, SEO, or feed paths.
4. A child-image, variant, or package read failure is an error, not an empty
   successful product response.
5. Admin reads and writes use authenticated server boundaries with role checks.
6. Admin mutation has an audit record and does not expose a browser service-role
   key.
7. A store dashboard must surface query failure; it must not convert a schema
   error into a zero-sales or empty-catalogue state.

## Auth, RLS, and server functions

1. Client identity is resolved through the approved auth middleware; raw session
   reads are not used as an authorization decision.
2. RLS is a database boundary, not a UI convention or JavaScript redaction layer.
3. Privileged server clients are used only inside server-only modules and never
   serialized to the browser.
4. Ownership, role, capacity, and state transitions are enforced at the server
   or database boundary.

## Sessions, clubs, leagues, and tournaments

1. Joining, leaving, kicking, rejoining, registration, roster, and fixture
   transitions are explicit state-machine operations.
2. A kicked participant cannot clear the kicked state through a leave operation.
3. Capacity and duplicate registration decisions are atomic.
4. Flex, Team League, and Tournament must reuse the existing domain models rather
   than create parallel replacement engines.
5. A visible control must have a connected action, loading state, failure state,
   success state, and permission behavior.

## Importer and MCP

1. Import is factual extraction into a private draft.
2. Supplier claims retain provenance and cannot silently become public retail facts.
3. Import requests are idempotent and retryable without duplicate drafts.
4. Publish requires an explicit operator action and never occurs as an import side
   effect.
5. MCP tools use the same server boundaries as the UI; the MCP surface is not a
   bypass around authorization or validation.

## UX and evidence

1. Every user-facing surface has empty, loading, restricted, failed, and success
   states where the state is meaningful.
2. Widths 360, 375, 390, 430, and desktop are first-class QA targets.
3. No tab, button, form, or admin subtab is accepted as functional from its label
   or a toast alone; input, output, persistence, reload, and negative paths are
   observed.
4. Realtime failure is visible and bounded; retries do not create subscription or
   telemetry storms.

## Astra review checkpoint (2026-09-12)

The public Store boundary is a database/API contract, not a frontend projection:

1. Anonymous and ordinary authenticated catalogue reads use the same explicit
   allow-list of storefront fields. Authentication alone must not expand the
   public column set or row set.
2. The public row predicate is intentionally live and public only. Draft,
   inactive, archived, non-catalog-visible, and private supplier/import rows are
   excluded at the database boundary.
3. Admin and importer/provenance fields remain private. A selected-column list in
   JavaScript, a hidden UI field, or a browser-held service key is not a security
   boundary.
4. List, PDP, SEO, feed, and embed paths must name the same approved public
   projection. No `select("*")` or equivalent wildcard may be used where a
   restricted column could be returned.
5. MCP schema discovery must use a code-owned, least-privilege contract. It must
   not expose `information_schema`, `pg_catalog`, arbitrary identifiers, or
   unrestricted SQL through a public PostgREST path.
6. Release proof must exercise anon, ordinary auth, service/admin, list, PDP,
   SEO, feeds, embeds, and negative controls for draft/private rows and
   importer/provenance metadata. Source presence is not proof of grants,
   policies, schema cache, deployment, or browser behavior.
