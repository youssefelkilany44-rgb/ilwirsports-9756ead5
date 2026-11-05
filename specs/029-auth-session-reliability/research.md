# Research and decisions

## Auth and privacy

- **Decision:** keep the existing Lovable broker and safe internal redirect policy; reproduce the verified-but-stuck phone journey rather than assuming a provider or CAPTCHA cause. Restore the preview-only revision guard from the reviewed 028 fix.
- **Rationale:** the photos show a verified state, while the current source already uses broker calls and CAPTCHA helpers currently return true. The guard regression is independently reproduced but concerns framed previews.
- **Alternative:** switching every provider to a new auth stack or disabling a security gate without evidence is rejected.
- **Reference:** [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls). Confirm actual provider configuration separately.

## Chat delivery

- **Decision:** evaluate an existing client-supplied UUID primary key as the stable send/retry identity. Reconcile authorized rows by exact ID, session and author; retain an unknown state if a read or outcome is uncertain.
- **Rationale:** source types allow Insert.id and the table has a UUID primary key. Live read-only privileges show authenticated INSERT on the table and INSERT/SELECT on id, with RLS enabled. Role-specific behavior and concurrent retries still require tests.
- **Alternative:** matching only body/time or automatically retrying an uncertain insert can duplicate or conflate messages.
- **Reference:** [PostgreSQL unique constraints](https://www.postgresql.org/docs/current/ddl-constraints.html#DDL-CONSTRAINTS-UNIQUE-CONSTRAINTS).

## Keyboard and maps

- **Decision:** measure actual browser/native viewport and keyboard geometry before changing the shared inset; retain an accessible single effective source per runtime.
- **Rationale:** the current web hook and native bridge both write an inset; this is a source fact, not proof of the screenshot's root cause.
- **Alternative:** globally zeroing the inset or assuming all mobile browsers resize identically can hide controls.
- **Reference:** [MDN VisualViewport](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport) and [viewport metadata](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport).

## Existing 028 work and release

- **Decision:** reuse the map/capacity WIP and existing task T070; verify current code, commit and tests before implementing. Keep basic AQI free.
- **Rationale:** 028 already covers these requirements; duplicates create conflicts and stale checkboxes.
- **Alternative:** bulk-applying historical SQL or making an unverified rollout solely to close a task is rejected.
- **Unknowns retained as evidence gates:** exact deployed SHA, live provider behavior, real device geometry, current migration state at cutover and connected MCP exposure.
