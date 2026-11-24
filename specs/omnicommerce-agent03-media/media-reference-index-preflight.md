# Media reference index candidate (Agent03)

Proposed version: 20261124223950; reservation pending Agent05. Do not move into production migrations until reserved and checked against local, remote and target history.

Exact source: `media-reference-index.sql`. SHA-256 of working bytes: `E0E8A6DA4BC005753E60FF2D9116E7F3F7948C5C5FE5B5A61E45B622A96D05B4`.

## Apply prerequisites

- Existing media library, visual pages, and typed media lineage migrations; the latter must be applied before this candidate.
- Confirm all 14 pinned sources and columns in target schema (migration preflight checks and fails if missing), including actual UUID and revision key types. Review trigger workload, privileges and any existing same-name tables/functions/triggers; check active lock holders.
- Apply only as Agent05, inside the approved transactional migration runner. DDL uses 4-second lock and 30-second statement timeouts. It creates no initial backfill, public ACL, asset deletion, content update or storage operation.
- Run exact SQL on disposable native PostgreSQL before any target apply. PGlite synthetic-schema tests are evidence of behavior, not target proof. Test concurrency with live writer, backfill, truncate and rollback; ensure FK key-share checks do not conflict with progress row NO KEY UPDATE lock. Table ROW SHARE lock precedes progress lock to preserve truncate ordering.

## Backfill and verification

Use authenticated admin UI or registered MCP `store_media_reference_backfill` after deployment; one known source per request, at most 100 rows, default 25; stable UUID keyset, compound revision keyset for page revisions; no SKIP LOCKED. Repeat exact request UUID to retrieve durable receipt, never silently advance another batch. Continue with fresh request IDs until each source is backfilled; inspect explicit gap counts. Staff inspection is read-only. Source triggers update references atomically with writer transactions, including rollback, replacements and deletion. Truncate resets coverage. Oversized fields (>2 MiB) create explicit gaps.

Validate in target as Agent05 using read-only queries:
- 14 source rows; expected trigger pair on every source; no direct index table access for anon/authenticated/service_role; RPC execute only service_role.
- Before backfill every source pending. After bounded batches verify coverage and sample content-addressed paths against source records and retained history. Confirm derivative source dependencies and no self-usage for plain uploads.
- Confirm result schema contains exact asset ID, count, coverage, `complete:false`, `physicalDeletionAllowed:false`; no public exposure of source payloads.

## Recovery and scope

If source SQL fails, roll back transaction; do not deploy as if index existed. If already deployed and triggers cause unexpected writer overhead, Agent05 may prepare and independently review a forward migration removing these specific triggers and explicitly invalidating coverage, preserving references and receipts for diagnostics. No ad-hoc trigger disable, storage deletion, or ledger manipulation. Existing usage endpoint only uses bounded old scan on missing RPC.

The index recognizes conservative content-addressed library path mentions and typed derivative source hashes across pinned sources; external aliases, other buckets, unseen writers, future tables and oversized fields remain possible. Counts are known references per record/field, not exhaustive uniqueness of use. Physical public deletion remains disabled regardless of coverage. Native target concurrency, live backfill, authenticated UI and actual MCP acceptance are not yet verified.
