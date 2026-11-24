# Agent 04 Round 2 — workflow and article delivery slice
Source: owner Round 2 assignment sections 3–5, 10–12 and Agent05 acceptance E1/E2/F1. This is a scoped implementation spec, not the missing standalone original master.
- FR-001: saved, versioned workflows, one daily/weekly/publication trigger, typed conditions, ordered allow-listed actions; create, edit, activate, pause, test and cancel.
- FR-002: execute transaction-local actions without a browser; bound work, deduplicate commands/events, skip stale events, roll back on interruption, backoff and dead-letter failures; actual steps/attempt receipts.
- FR-003: admin UI and authenticated MCP, signed exact-command approval, no arbitrary code, real customer send or financial mutation.
- FR-004: oldest/priority eligible unlinked products enter existing Article Brain, never replace existing articles; current product-version fence at auto publication.
- FR-005: immutable committed CMS transition receipt distinct from actual HTTP/indexing; read through existing admin status.
- SC-001: isolated SQL tests verify negative grants, deduplication, stale events, retries/cancellation, manual preservation, source-version conflict and actual receipt.
- SC-002: Agent05 integrates registry and reviewed migrations; actual hosted scheduler, isolated live product, public URL/sitemap and workflow history must be independently verified.
Out of scope for this slice, still required by Round 2: canonical Agent02 event contract and external action leases/receipts; other domain actions (feed, consent campaigns, payments, refunds, entitlement, stock, Store Brain metrics, SEO and marketplaces), real delivery and provider acceptance.
