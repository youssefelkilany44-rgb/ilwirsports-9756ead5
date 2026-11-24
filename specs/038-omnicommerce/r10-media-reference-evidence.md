# R10 media reference serialization repair

## Scope and identity

- Worktree: `D:/app/ilwir-omni-agent05-r10-media`; branch: `fix/omnicommerce-r10-media-bound`.
- Base: `f6e3ae3408dd45c5684ff0d18f8a35b8d82bf7d1`.
- Only the allocated, not-applied reference migration, its focused regression, native harness and this evidence are changed. The independent specification SQL twin is intentionally untouched because its bytes differ.
- Allocated migration `20261124224600`: original SHA-256 `919d4dadcbe9aad05ae1773de8cfbba56a63bfd7c74daa37f45373344df5f4e0`; corrected SHA-256 `66b82338e4fd731ebd8622f2c2f51a1123476f314ee0183a6e1f2dc4660b8471`.
- Coordinator's production preflight found no history row or reference-index objects for this version. No production mutation is performed by this lane.

## Change and regression

The trigger and backfill now pass the typed source row and read only migration-owned allowlisted fields. They do not convert OLD, NEW or an entire backfill row to JSON. Deleted rows need only their keys. An unchanged indexed field set exits without rebuilding references.

Text is bounded by byte length. JSONB is bounded by its detoasted binary length, then only string keys and string values are extracted. Numeric, boolean and null values are not rendered as whole JSON text. Oversized fields retain explicit coverage gaps and never authorize deletion. A source-specific dynamic backfill statement avoids a cached composite-record plan being reused across differently shaped source tables.

The real failure control adds a custom column whose JSON cast throws. It proves whole-row conversion actually fails, while the corrected insert/update/backfill/delete paths preserve references without touching that column. Other checks cover compressed oversized JSONB, nested/key references, large numeric values, compound revision key changes, rollback, replay, ACLs and deletion gaps.

## Completed validation

- Before correction: 11/12 focused tests passed; the custom-cast regression failed with `unrelated_payload_serialized` (`R10-media-red.log`).
- An intermediate run exposed a heterogeneous composite-record cached-plan issue; the correction is present.
- Final formatted focused source: 12/12 tests passed, exit 0, 3.11 seconds (`R10-media-final-focused.log`), with one Vitest worker.
- Scoped ESLint on the modified test passed after formatting (`R10-media-scoped-lint-fixed.log`, exit 0).
- Bash syntax check passed on the transferred native harness. All five transferred files matched their Windows byte lengths and SHA-256 values.
- Target read-only column preflight confirmed every present allowlisted field has the expected text/jsonb type. `store_media_uploads`, `store_visual_page_revisions` and `store_visual_page_receipts` are absent and require their actual predecessor migrations. Receipt: `R10-media-target-column-preflight.json`.
- The native harness now uses actual `20261124223000` visual pages, `20261124223100` media library and `20261124223750` media lineage before the corrected index. It checks real visual-authority revision/receipt capture, competing source-update/backfill workers, transaction rollback, request replay, ACLs, bounds and conservative coverage. It pins initdb/server/createdb/psql to one supplied binary directory and refuses a non-17.6 engine by default.

## Review and release limits

The exact-base automated review reports one R11 blocker because an existing integration migration file was edited. Its generic label says applied; separate target evidence establishes that this allocated candidate has never been applied. The guard was not altered or suppressed. Coordinator must retain the before/after hashes, independently review the SQL, and run the normal review against current main, where this version is a new file.

At this source checkpoint, exact PostgreSQL 17.6 native execution remains **PENDING**. The official source archive has verified SHA-256 `e0630a3600aea27511715563259ec2111cd5f4353a4b040e0be827f94cd7a8b0` and is building with `make -j1` under an isolated scratch prefix. Missing build tools were extracted from checksum-verified official Debian packages into a private directory. No PostgreSQL service or system library was replaced. Initial Windows WSL package attempt failed on stale indexes before installing packages; apt indexes were refreshed, but the proposed shared libc upgrade was not executed.

No full TypeScript/guard, independent SQL approval, production DDL, main push, deployment, live storage acceptance or physical deletion authorization is claimed. These remain coordinator gates.

## Skills used

- Actual WorkBuddy hub and catalog; Database Schema Design & SQL Query Tuning Expert SKILL.md and complete referenced persona.
- PostgreSQL 17 official build and prerequisite documentation, source archive and published SHA-256.
