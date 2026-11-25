# R10 free-product journey scheduler integration

The frozen journey source86aff949fd12114fb8bc7e6069baffbc6f4ca52f is integrated as01f4d1f13a4dae3a8d82c44eef6157776b058df8. This follow-up connects it only to the existing authenticated broadcast-dispatch hook.

An exact ILWIR_FREE_PRODUCT_JOURNEYS_ENABLED=1 invokes drainFreeProductJourneys(3). Other flag values leave it disabled. Cron authorization precedes every read and worker. The worker retains its own channel credentials, provider flags, disabled-by-default reviewed policy and fresh source/consent fences. Its result is exposed as freeJourneyResult; queued_for_dispatch does not become an acceptance or delivery claim. An unavailable journey result is retained as unavailable with HTTP503, without retrying uncertain work; the independent wishlist drain still runs.

The existing announcement/email filters are preserved. No new schedule or provider is created and no flag is activated. Actual digital access/reward authority, migration order and the entitlement stop-trigger footprint remain the Agent02/Agent05 integration dependency recorded in r10-free-product-journey-evidence.md.

Focused Windows process53488:43 tests/3 suites passed, exit0, at09:12MYT. This covers the actual hook6, durable worker29 and existing email8. Scoped ESLint/formatting exit0 and git diff checks precede commit. Exact command and environment are recorded in r10-free-journey-hook-tests.json. Unchanged SQL already has the real PostgreSQL17.6 native receipt from the frozen child source; this integration adds no SQL.

Independent review of the pinned combined journey and hook remains pending. Full protected guard, reviewed production migration/activation, source-identical deployment and signed-in journeys remain open. No customer message or production database operation was performed.
