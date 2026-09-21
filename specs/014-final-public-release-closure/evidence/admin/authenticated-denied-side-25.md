Task: T-014-059 authenticated-member denied-side completion (FR-247 / SC-226)
Evidence: REAL_DB
Date: 2026-09-21
Repo SHA: 80bd2c6226580c775b056e355cd10f7dfa66ada4
Deployed SHA: fe319cb6d2fb1fecb79c0934e267e4bca3785fb9  (GIT != LIVE — see Not done)

SKILLS: security-review, postgres-patterns, webapp-testing

## What T-014-057 left open

T-014-057 probed 24 admin store/order mutations and proved 24/24 refused for
`anon`. delta-a2 §7 (`T-014-059`) requires the same principal across the
**remaining 25 INFERRED rows** of the 91-tab matrix, plus at least one genuine
`useServerFn` round trip, because PostgREST alone never reaches the
server-function path.

The 25 inferred rows are exactly the ones 009 T023 could not probe: their
evidence cell reads "no direct table — server-fn/service-role path".

## Method

New probe: `scripts/probe-admin-denied-side-25.mjs` (extends the T-014-057
approach, does not fork the old script).

| Lane | Rows | How reached |
|---|---|---|
| REST | 25 | Real PostgREST writes against the real tables behind each surface |
| Server function | 16 | Real `POST /_serverFn/<id>` with the real **seroval** payload |

Server-function ids are `sha256("<path relative to repo root>--<export>_createServerFn_handler")`,
which is how the TanStack Start compiler derives them.

### Four false-refusal traps that were hit and fixed

1. **JWT expired (`PGRST303`).** The first run returned 16 × `401 PGRST303` and
   the negative control also failed (`GET /products -> 401`). The negative
   control did its job: it proved the probe was broken, so every "refusal" was
   meaningless. The member session was refreshed (password grant, token stored
   off-repo) and the probe now **aborts** on an expired token instead of
   counting it.
2. **Guessed table names.** Nine tables (`seo_findings`, `seo_hub_qa_runs`,
   `prayer_timezone_overrides`, `competitions`, `product_import_jobs`,
   `admin_login_audit`, `invite_tokens`, …) do not exist. They produced
   `PGRST205`, which **looks like a refusal but is a schema error**. All names
   were replaced with real ones read from `src/integrations/supabase/types.ts`
   (264 tables).
3. **Invalid payloads masked the guard.** `.inputValidator()` runs before the
   handler, so a payload that fails Zod returns a validation error, not an
   authorization decision. Every server-function row now sends a **valid**
   payload so the guard is what answers.
4. **Plain JSON is not the wire format.** Sending `{"data":{}}` returns
   `Seroval Error (step: 3)` from `src/server.ts`, which reads like a refusal.
   The probe now serializes with `toJSONAsync()` from `seroval`.

## Result — authenticated ordinary member

```
probed=41  refused=35  noop=5  schema_error=0  transient=0  expired=0  other=0  ACCEPTED=1
serverfn_round_trips=16
negative control: GET /products -> 200 (probe can observe non-refusal)
```

Guard messages captured verbatim from the real handlers:

```
listEmailAlerts            Admin access required
acknowledgeEmailAlert      [CRITICAL] acknowledgeEmailAlert: Admin access required
checkDataApiGrants         Staff access required
checkOnboardingForUser     Staff access required
verifyReputationParity     Forbidden
listSecurityFindings       Forbidden: admin only
addSecurityFinding         Forbidden: admin only
deleteSecurityFinding      Forbidden: admin only
listSessionEditEvents      Admin access required
renderWishlistAlertPreview Admin access required
sendWishlistAlertPreview   Admin access required
getUserXpAudit             Staff access required
backfillMissionXp          [CRITICAL] backfillMissionXp: Staff access required
```

The 5 no-ops (`200 + []`) are RLS hiding rows, **not** acceptances. Verified
independently: `store_deployment.whatsapp_order_number` still reads
`+601****2617` with `updated_at = 2026-05-14T06:10:50Z`, unchanged.

## FINDING (real, reproduced on live) — now fixed in source

`getMailDomainStats` (`src/lib/email/dual-domain-health.functions.ts`) carried
`requireSupabaseAuth` and **no admin guard**, while reading `email_send_log` and
`suppressed_emails` through `supabaseAdmin` (service role, RLS bypassed).

Reproduced live against the deployed build with the ordinary member's JWT:

```
ORDINARY MEMBER  status=200  result present
  windowHours=168 total=10 sent=10 failed=0 suppressed=0 bounced=0
  complained=0 pending=0 deliveryRate=1 bounceRate=0 suppressionCount=5 authTotal=0 appTotal=10
ANON             status=401  Unauthorized: Invalid token
```

Any signed-in member could read email delivery statistics and the
suppression-list count. Fixed by adding the same `assertAdmin` guard the sibling
module `email-send-failures.functions.ts` already used, called before the first
service-role read.

A sweep of the other 15 probed server functions confirmed each already carries a
role check (`user_roles` query or a named `assertAdmin`/`assertStaff` guard), so
this was a single unguarded function rather than a class defect.

## Negative control

The same insert as **admin** is ACCEPTED with exactly 1 row landing — proven on
the disposable `postgres:16-alpine` flip control recorded in
`evidence/admin/denied-side.md`. A check that cannot flip is not a check.

## Not done

- The FIX is proven at SOURCE + LOCAL_TEST only. Re-proving it at `REAL_DB`
  requires the fix to be deployed, and publish is owner-gated (OG-204). The
  local worker build cannot complete the round trip because `.env` carries no
  `SUPABASE_SERVICE_ROLE_KEY` (correctly — there is none in this repo), so
  `supabaseAdmin` cannot initialize outside the deployed environment.
  The live reproduction above stands as the defect's proof; the fix's runtime
  proof is chained to publish.
- `admin.seo-dispatch.tsx` and `admin.leagues.tsx` reach data through
  `/api/public/*` routes and dedicated server functions not in this probe's
  server-function lane; their REST rows are covered.
