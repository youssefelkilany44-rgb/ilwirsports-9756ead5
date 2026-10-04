# 015 security sweep (T090) — 2026-10-04, branch `feat/015-omni-store`

Scope: the 015 diff vs `c3fad8c6c` (170 src+migration files). Method: the
five `security-sweep` checks + `security-review` checklist, executed as
source assertions in `src/test/015-security-negatives.test.ts` (18 passed)
plus a secret-pattern scan of the changed sources.

## Result: no P0, no P1. One P2 note (below).

### 1. RLS / authorization — PASS
- One staff authority (`staff-guard.server.ts`: `assertStaff`/`assertAdmin`,
  fail-closed `StaffAccessError`); product authority + every write audited
  to `store_audit_log`.
- MCP tools staff-guard every call (`requireStaff` + `guardStaffError`);
  competition actions additionally two-step + `logAdminMutation`.
- Ask store actions hidden behind `staffOnly` + execute-time role guard.
- Trust settings: public read, admin-only write (migration policies +
  `has_role` check in the setter).
- Free-claim rail is intentionally public (guest email is a feature):
  zod-validated, RPC-enforced limits, email stored hashed only.

### 2. Webhook / token integrity — PASS
- Publish confirm tokens: HMAC-SHA256, `timingSafeEqual`, 15-min TTL,
  readiness-fingerprint binding (stale preview cannot publish).
- Signing key is server env (`SUPABASE_SERVICE_ROLE_KEY`), never a literal.
- Flex rotating scan: HMAC 15 s steps, consume-once, issuer self-scan
  rejected in SQL.

### 3. Secrets — PASS
- Pattern scan (`sk-live`, `sk_test`, `AKIA`, private-key blocks, salt
  assignments, long quoted api keys) over all changed sources: clean.

### 4. Input validation — PASS
- New server fns carry zod `inputValidator`s (trust settings, free claim,
  quote schemas, MCP tools). Raw DB text never reaches shoppers
  (`freeClaimErrorMessage` map, mapped quote codes, i18n errors).

### 5. Data exposure — PASS
- Presence: coordinates are RPC args only — zero lat/lng columns (asserted);
  purge + service-role-only secret/purge functions.
- Entitlements: owner-select RLS, definer-only writes, private bucket with
  no anon policies, hashed email.
- Downloads: server-side ownership, no client-supplied user id, 600 s
  signed URLs, decision audit + deduped admin alert.
- Migrations: every RPC-bearing 015 migration pins `search_path` and
  revokes from PUBLIC/anon (asserted per file).

## P2 note (not blocking, verify in Phase D)
- `recompute_league_standings(uuid)` (20261003108000) is GRANTed to
  `authenticated` with no in-function role check. It only recomputes the
  standings read-model from sheet-gated inputs (T073), but confirm the
  intended caller set during the Phase D live pass.
