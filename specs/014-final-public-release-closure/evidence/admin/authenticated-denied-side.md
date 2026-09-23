Task: T-014-057 authenticated ordinary-member denied side
Evidence: LIVE_DB
Date: 2026-09-21

SKILLS: security-review, ilwir-codebase-workflow

A disposable owned QA member was created through the public approved Supabase Auth signup/password-grant path. Its JWT was stored only in Hermes scratch outside the repository and was never printed or committed. Decoded claim: `role=authenticated`; service/admin tokens are explicitly refused by the probe.

Result:

```
principal: authenticated member JWT (token_len recorded only, jwt.role=authenticated)
probed=24 refused=18 noop=6 ACCEPTED=0 other=0
negative control: GET /products -> 200
```

The six HTTP 200 responses were PostgREST `[]` no-ops for filters matching rows hidden by RLS, not accepted writes. The probe now distinguishes them from 2xx responses returning rows. A real visible product was then PATCHed by id: HTTP 403 / SQLSTATE 42501, and a GET confirmed the title was unchanged. `store_deployment` was also read before/after a tagged PATCH: the PATCH returned `[]`, and the row remained unchanged.

The stale `admin-91-tabs-denied-side.test.ts` was repaired:

- removed the source-only `requireAdminSession` assertion as authorization proof;
- removed silent offline/network success paths;
- live runtime test is explicitly skipped when no out-of-repo member token exists, never passed;
- when a token exists it runs the probe and requires `jwt.role=authenticated`, `ACCEPTED=0`, and the readable-products negative control;
- the probe exits non-zero if any mutation returns rows.

NOT DONE: the legacy 91-tab matrix still has 25 non-store rows marked inferred; this proof closes the authenticated Store/Order mutation surface only.
