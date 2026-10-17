# PROMPT C: Review → push (Spec 021 v2)

```text
PHASE C. Review; do not build. Load these skills: `github-code-review`, `security-review`, `wb-expert-code-review-expert`,
`database-migrations`, `verification-loop`. Diff: origin/main..HEAD on fix/017-launch-blockers.

1. Severity-ranked review (Critical/Major/Minor), each with file:line and a fix. Fix Critical/Major now. Mandatory focus areas:
   - has_role migration: run the 6×6 truth table; grants must be net unchanged; forward-only.
   - delete_store_product_if_unordered: service_role-only EXECUTE; p_actor checked; FK race mapped to has_orders.
   - Locale provider: no module singleton left (grep `= createLocaleStore()`); SSR equals client for ar/ur.
   - Journey: no email/phone/address keys; reads and denials audited; cursor exhaustive.
   - Worship: 0 analytics emissions; ad loaders gated before mount.
   - MCP: preview writes 0 rows; one audit per change; registry is 110.
2. Gate: run `node scripts/review-diff.cjs --base origin/main` (R10 now covers the sanitizer and both A-B-A markers;
   R11 sees the revoke), `node scripts/env-secret-scan.cjs`, `bun install --frozen-lockfile` dry check, tsc no-emit, and
   the guard tests. No local production build unless a shared build boundary changed.
3. Fetch. If the Lovable bot pushed, ff-merge or rebase, keep its migrations, and RE-APPLY any stripped guard
   (previewAuthStorage A-B-A, ssr-error-sanitizer).
4. Push main through the pre-push guard (never --no-verify, never force). Hand the owner the migration apply order from
   quickstart.md (dry-run, lock_timeout 8s, BEGIN/COMMIT, catalog re-read). The owner applies the migrations and presses
   Publish. A push is not a deploy.
End with exactly: PUSHED <sha> — READY FOR PHASE D.
```
