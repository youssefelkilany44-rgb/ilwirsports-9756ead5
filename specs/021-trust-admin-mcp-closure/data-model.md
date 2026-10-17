# Data Model — Spec 021 v2

No new user-facing tables. Two forward-only migrations add functions + one audit index; everything else is derived read models.

## Derived read models (TypeScript, no storage)

### RequestLocale
| Field | Type | Rule |
|---|---|---|
| locale | `Locale` = `"en"\|"ms"\|"ar"\|"id"\|"tr"\|"ur"\|"fr"` (`src/lib/i18n.tsx:19-20`; SEO market codes stay in `src/lib/locales.ts`) | must be supported; else fall through |
| dir | `"ltr"\|"rtl"` | derived from locale |
| source | `"route"\|"cookie"\|"profile"\|"header"\|"default"` | precedence in that order (FR-040) |
Lifecycle: resolved once per request in root loader → serialized → one store per app instance. Client switch updates store + cookie `ilwir_locale` (existing name, `i18n.tsx:23`).

### OpenSessionSnapshot
| Field | Type | Rule |
|---|---|---|
| snapshotId | string | `${definitionVersion}:${asOfBucket}` |
| definitionVersion | `"open-v1"` | bump on predicate change |
| asOf | ISO string | bucketed (e.g. 60 s) and shared by Home and /play |
| expiresAt | ISO string | asOf + TTL |
| openSessions | `{state:"ok"\|"zero"\|"unknown"\|"error"\|"stale", value:number\|null}` | value null unless exact count succeeded |
Predicate: `sessions.visibility='public' AND status IN ('scheduled','live') AND start_at >= asOf`.

### KpiResult
`{state:"loading"|"empty"|"error"|"auth_lapse"|"ok"|"offline", value:number|null, asOf:string}` — value null unless state ok/empty.

### PageResult<T>
`{rows:T[], from:number, to:number, total:number /* exact */, order:string}` — UI renders "Showing {from+1}–{to+1} of {total}".

### JourneyEvent
| Field | Type | Rule |
|---|---|---|
| occurred_at | ISO string \| null | null ⇒ "time unknown" (OD-7); sorts last |
| source | enum: profile, onboarding, session_participant, session_host, participant_payment, order, club_member, club_membership, support_thread, report, suspension, membership_event, analytics_page | one adapter each |
| id | uuid/string | source row id |
| kind, label | string | non-PII label only |
| ref_table, ref_id | string | deep link target for admin |
| actor | `{id, display_name}` | from `profiles(id, display_name, username, avatar_url)` only (column grants) |
Cursor: `(occurred_at DESC, source, id)` encoded base64url JSON. Excluded always: email, phone, address, payment instrument, worship rows (FR-042).

### RecurringRail
`"plan" | "adhoc" | "none"` — plan if `hitpay_plan_{cycle}_id` non-null; adhoc if tier active, price>0, currency MYR, HitPay ready; none otherwise.

### PerkAvailability
`"built" | "unbuilt"` from `UNBUILT_PERKS` (`src/lib/membership-perks.ts:176`); pledge keys do not exist (removed `:195`).

## Store lifecycle (state machine)
```
draft ──publish(readiness)──▶ published ──unpublish──▶ unpublished ──archive──▶ archived
  ▲                                ▲  └──────────────republish──────────┘            │
  └───────────────restore (hidden, inactive draft; G1)───────────────────────────────┘
delete: allowed only when NOT EXISTS order_items ⋈ product_variants(product_id) (any status, active or archived variant) — G2
```

### ProductPatch (typed, G3)
`productSchema.partial().omit({id, is_active, validation_intent}).strict()` from `src/lib/store-product-schema.ts:37`, plus
`customer_input_schema` (validated by `parseProductInputDraft`, `src/lib/product-personalization.ts:141`), `publish_at`, `early_access_until` (ISO datetime | null).
Protected/unknown keys ⇒ `isError:true` before any write.

### SignedUploadGrant (G8)
`{path, bucket:"private digital", productId, actorId, expiresAt (≤ provider max; proposed ≤10 min, UNVERIFIED vendor limit), issuedAt}` — returned only on confirm; attach requires object at exact `path`.

### StoreMutationAudit
Row in existing `store_audit_log` (`20260514061054…sql:175`; columns action, actor, entity, entity_id, before, after, created_at):
`{action:"mcp.<tool>", actor, entity:"product", entity_id, before, after, idempotency_key}`. `idempotency_key text` is **new** (column absent today — verified in types.ts) with a partial unique index where not null. Exactly one per changed confirm; none for preview/no-op/retry.

## Migrations (forward-only; owner applies after Phase C; lock_timeout ≤ 8s)
| File | Contents | Lane |
|---|---|---|
| `supabase/migrations/20261017090000_has_role_admin_superset.sql` | `create or replace function public.has_role` superset body; `revoke all … from public; grant execute … to anon, authenticated;` (net unchanged) | ADM |
| `supabase/migrations/20261017091000_admin_aggregates_journey_audit.sql` | aggregate RPC(s) needed by FR-015 group-bys (SECURITY DEFINER, admin-checked, revoke public/anon) | ADM |
| `supabase/migrations/20261017092000_store_safe_delete_and_audit.sql` | `alter table public.store_audit_log add column if not exists idempotency_key text`; `create unique index if not exists store_audit_log_idem_uq on public.store_audit_log(idempotency_key) where idempotency_key is not null`; `delete_store_product_if_unordered(uuid)` | COM |
