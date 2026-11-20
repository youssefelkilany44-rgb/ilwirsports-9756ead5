# Spec036 R231 — atomic new-player category and join retry (20 Nov 2026 MYT)

## Exact production baseline
- Read-only public profile aggregate: 95 profiles with gender NULL, 91 male, 1 female. This is **not** evidence of 95 join failures and contains no identifying data.
- A men/women session can reject joining with CATEGORY_RESTRICTED. The existing session page already provides an inline category sheet after PHONE_REQUIRED, preserving lineup choices and paid/free join state.
- Existing getMyCategory() uses get_my_profile_sensitive_fields() with SECURITY DEFINER; the authenticated role has SELECT on profiles.id and UPDATE on profiles.gender, but deliberately **no SELECT on profiles.gender**. A plain PostgREST UPDATE with a WHERE gender IS NULL predicate fails 42501; widening the sensitive column grant is not acceptable.
- Old sheet treated failed/unknown profile reads as eligible to pick a category. Old saveMyCategory checked category and then separately wrote profiles.gender, allowing an error-path write and potential race between simultaneous choices.

## Safe scoped correction
- New migration 20261120124000_spec036_r231_atomic_player_category.sql creates public.set_my_player_category_once(p_category text). A SECURITY DEFINER function, search_path pinned to pg_catalog/public, validates male/female only, reads auth.uid() without a caller-supplied user ID, and performs **ONE UPDATE ... WHERE id=auth.uid() AND gender IS NULL**. Competing saves cannot overwrite a first set value. Returns only a bounded status string. Never modifies session, payment, team, RLS or an already populated category.
- Explicitly REVOKE function EXECUTE from PUBLIC and anon; GRANT only authenticated. The session's join_session server RPC remains the definitive admission/phone/paid/waitlist/lineup gate.
- The existing saveMyCategory serverFn calls only the atomic self-scoped RPC, never a direct client UPDATE. Unknown/missing function, invalid response, missing profile and RPC error fail closed; existing category reports already_set, preserving mismatch UX. getMyCategory treats missing rows, unknown category types and errors as unknown rather than assuming unset.
- UI does not show choices when the protected lookup fails: visible error and retry profile check instead. Seven supported translations supplied (en/ms/ar/id/tr/ur/fr). A successful save still follows the existing same-session join-resume, never auto-approves a payment.
- The existing 026 lineup fixture missed the required useQueryClient mock, making its two tests fail before assertions. Fixed **test only**, no lineup production change.

## Acceptance evidence
- [x] 80/80 focused join, phone, category, lineup and payment-flow regression checks PASS across five suites.
- [x] Additional seven **executed PostgreSQL PGlite** tests PASS against exact migration (role EXECUTE grants, own-row update, duplicate denial, missing/invalid actor, missing profile, serialized overlapping first-time choices). This is local PG execution, not a signed-in production test or a separate-connection concurrency stress test.
- [x] Full committed 8GB TypeScript / diff review / protected prepush guard PASS; non-force PR #156 merged (4b6860d1d31b22401dcf235c6008a80952dd9a36).
- [x] Exact migration applied and recorded on production BEFORE code: SECURITY DEFINER + auth.uid() NULL-only UPDATE, authenticated EXECUTE true, anon false, no profile row altered (187 total; 95 still unset).
- [x] Lovable exact main SHA import, one deployed release 51e89a92-4e3d-4ead-8042-da5f1bef9019, official x-deployment-id matched and 9/9 public routes; future real session pages hydrated to correct fees, titles, Join buttons and no page errors.
- [ ] Authenticated isolated QA account with genuine first-time gender+phone join, men/women mismatch, free/paid QR/pay-at-venue, waitlist, failed lookup and duplicate tap, **without real customer payments**. Without a safe QA account, explicitly leave signed-in E2E open.
- [ ] Other Spec036 tasks: current v18 ChatGPT MCP echo + privileged status accepted with real production receipts; older v17 registration still stale. GitHub hosted CI account-level runner startup, GA4 Admin key events, Article Brain provider outcome reliability, Google index/AdSense and older owner annotations remain independent.

## Safety
No data backfills, account impersonation, fake joins/receipts, migrations that widen profiles.gender SELECT or changes to existing gender values. Security function is deliberately limited to initial NULL state and the authenticated actor. The normal profile edit flow is separate and remains governed by its existing permissions.
