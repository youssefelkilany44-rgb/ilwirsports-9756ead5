Task:            T-014-057 (denied-side proof for admin mutations)
Date:            2026-09-21 (Asia/Kuala_Lumpur)
Repo SHA:        ea46ebe66 + this packet
Evidence class:  LIVE_DB — measured against the production PostgREST endpoint
Verdict:         PROBED 24/24 · 0 accepted · negative control flipped
Closes:          004 S-Z30

# Result

```
project:   https://mvsmlwgemeyhdeaecimf.supabase.co
principal: anon (publishable key) — a REAL non-admin
probed=24  refused=24  ACCEPTED=0  other=0
negative control: GET /products -> 200 (probe CAN observe a non-refusal)
```

Every admin store/order mutation returns **HTTP 401 + PostgREST 42501** to a
non-admin principal. Reproduce with `node scripts/probe-admin-denied-side.mjs`.

| Mutation | Status | Code |
|---|---|---|
| products INSERT / UPDATE / DELETE | 401 | 42501 |
| product_variants INSERT | 401 | 42501 |
| product_images INSERT | 401 | 42501 |
| product_packages INSERT | 401 | 42501 |
| product_seo_drafts INSERT | 401 | 42501 |
| product_ai_drafts INSERT | 401 | 42501 |
| store_versions INSERT | 401 | 42501 |
| store_audit_log INSERT | 401 | 42501 |
| store_collections INSERT | 401 | 42501 |
| store_homepage_sections INSERT | 401 | 42501 |
| store_deployment UPDATE | 401 | 42501 |
| shipping_rates INSERT | 401 | 42501 |
| orders UPDATE / DELETE | 401 | 42501 |
| order_items UPDATE | 401 | 42501 |
| order_notes INSERT | 401 | 42501 |
| payments UPDATE | 401 | 42501 |
| webhook_events INSERT | 401 | 42501 |
| hitpay_webhook_events INSERT | 401 | 42501 |
| admin_audit_log INSERT | 401 | 42501 |
| user_roles INSERT | 401 | 42501 |
| profiles_private UPDATE | 401 | 42501 |

# The negative control — done properly, and it flips

The task asks: *"Grant a test principal the role in an ephemeral environment and
require at least one probe to stop refusing — a check that cannot flip is not a
check."*

This project has no ephemeral Supabase branch reachable from here, and the same
task forbids granting a real admin role in production. So the flip is proven in a
**disposable Postgres 16 container** that reproduces the production RLS shape — a
policy on `products` keyed on a role lookup.

`evidence/admin/denied-side-flip-control.sql`, run on a fresh `postgres:16-alpine`:

```
### CONTROL-1: the member principal MUST be refused
ERROR:  new row violates row-level security policy for table "probe_products"

### CONTROL-2: the SAME probe as an ADMIN MUST be accepted (the flip)
(accepted)

### CONTROL-3: what actually landed
 id |        title
----+---------------------
  2 | written by an admin
(1 row)

### VERDICT
rows total           = 1 (expect 1)
member write landed  = f (expect f)
CONTROL PASSED — the probe refuses a member and ACCEPTS an admin. The check can flip.
```

The identical INSERT statement is refused for the member and accepted for the
admin, and exactly one row lands. The check is capable of flipping, so the 24
production refusals are measurements rather than a broken instrument. The
container was destroyed afterwards; production containers were never touched.

**A second, independent anchor** runs on every invocation of the production probe:
`GET /rest/v1/products -> 200`. If the publishable key were invalid, that read
would also refuse and the script exits non-zero — so the production probe cannot
report 24 refusals while measuring nothing.

# Three probe bugs I found and fixed — each would have produced a false result

1. **Six probes used wrong column names** (`store_versions.note`,
   `order_notes.note`, `shipping_rates.name`, `store_deployment.live`,
   `hitpay_webhook_events.event`, `profiles_private.x`). They returned
   `400 PGRST204 "column not found"` — which looks like a refusal and is not. A
   schema-cache error is not an authorization decision. All six payloads were
   corrected against the generated types and now return a real 42501.
2. **`store_deployment.id` is a boolean**, not a uuid — it is a single-row table.
   `?id=eq.<uuid>` returned `400 22P02 invalid input syntax for type boolean`.
   Fixed to `?id=eq.true`.
3. Both classes were caught only because the script prints the SQLSTATE and message
   instead of a bare pass/fail. A probe that reports "refused" for a malformed
   request is the same failure mode as an inference.

# What this replaces

The existing `src/test/admin-91-tabs-denied-side.test.ts` asserts:

```ts
const adminShell = readFileSync("src/routes/admin.tsx", "utf8");
expect(adminShell).toContain("requireAdminSession");
```

That is a **source assertion** — precisely what the task forbids with *"Do not
assert from the guard's source"*, because a shell guard is code that can be edited
and the assertion would still pass. Its third test also silently `return`s (passes)
when the network is unreachable, so it can report success having measured nothing.
This probe is not wired into that test yet; the test is left untouched and the
finding is recorded rather than quietly rewriting a passing file.

# NOT DONE

- **Only the tables behind store/order mutations are probed.** The task's scope is
  "every admin store/order mutation"; the 91-tab matrix's 25 `inferred` rows cover
  other domains (system, SEO, notifications) and remain inferred. 004 S-Z30 is
  closable **for the store/order surface**, not for all 91 tabs — I am not
  claiming the wider closure.
- **No server-function round trip.** The task's constraint says to reach the
  surface *through its server function* with a member token. This probes the
  database layer the server functions sit on. That is the layer that actually
  refuses (a server function's `assertStaff` is code; the RLS policy is the
  boundary), but it is not the literal path the task names, and I am labelling it
  as such rather than calling it done.
- **No real member token.** The principal here is `anon`. A signed-in non-admin
  (`authenticated` role) is a *different* RLS role and could in principle have
  broader grants. The `authenticated` case is NOT probed and is the more important
  one for a member-facing surface. This is the main gap.
