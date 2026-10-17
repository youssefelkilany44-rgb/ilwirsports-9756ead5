# Quickstart — validating Spec 021 v2

## Source (Phase B/C, local)
Prereqs: managed Node `C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe`, repo `D:/app/ilwirsports2/_codex_work/phase-c-0929`, branch `fix/017-launch-blockers`.
```
T=C:/Users/joo/.workbuddy-ai/binaries/node/versions/22.22.2-6/node.exe
$T node_modules/vitest/vitest.mjs run src/test/021-root-locale.test.tsx --maxWorkers=1     # one file at a time
NODE_OPTIONS=--max-old-space-size=4096 node_modules/.bin/tsc --noEmit
node scripts/review-diff.cjs --base origin/main
node scripts/env-secret-scan.cjs
```
Never `npm run typecheck|build` (rewrites `public/version.json`), never local `vite build`.

## Live (Phase D, after owner Publish)
Step 0 identity: `curl -sI https://ilwirsports.app/ | grep -i x-deployment-id` + main bundle name; `/version.json` `build:"unknown"`
is platform-owned (Lovable build has no git; `scripts/bump-version.mjs:32-50` already handles detached HEAD) → identity = deployment id + bundle containing a marker string from the pushed diff. Mismatch ⇒ BLOCKED-ON-PUBLISH.

**Version identity on a detached HEAD (T058).** The Lovable build runs without git, so the build has no branch to read. `scripts/bump-version.mjs` resolves the branch from `GITHUB_REF_NAME`, then `rev-parse`, then `name-rev`, then the containing branch; on a detached HEAD it falls back to the committed `version.json`. That was proven on a real detached worktree during Phase B (it resolved to the containing branch). `build:"unknown"` in the deployed `/version.json` is therefore platform-owned and says nothing about the code. The identity signal is `x-deployment-id` together with the bundle hash and the pushed SHA, as bound in `phase-d-prompt.md`.

| SC | Scenario | Expected |
|---|---|---|
| SC-001 | 10 anonymous loads of `/` and `/play` | identical open-session figure |
| SC-002 | `/store`, `/product/qa-free-dua-card`, `/sitemap-products.xml`, feeds | no `qa-` product (PDP 404 or hidden) |
| SC-003 | `/`, `/play`, `/store` with ad blocker on/off | no "Sponsored slot unavailable", no empty frame |
| SC-004 | cookie `ilwir_locale` ∈ 7 locales × `/`,`/store`,`/sessions`,`/membership` | translated h1 in raw HTML; 0 React #418 |
| SC-005 | QA_ADMIN2 (super_admin-only if so provisioned) vs store_manager fixture | admin routes open / denied |
| SC-006/007 | `/admin`, `/admin/users` → user sheet → Journey | exact totals; last 5 actions < 30 s |
| SC-008 | MCP client on staging fixture product: G1–G10 preview→confirm | 1 audit per change, 0 on retry |
| SC-009 | QA_PLUS / QA_FREE* scenarios B, C, E | corrected assertions pass; D BLOCKED |
| SC-010 | CI on 3 throwaway PR commits | all 3 rejected |
| SC-012 | `/deen` network capture | 0 analytics, 0 ad/pixel requests |

QA accounts: env file outside repo `C:/Users/joo/AppData/Local/Temp/ilwir-d5/qa-accounts.env` (QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3). Agents never type passwords; signed-in lanes need owner-exported storageState (OD-8).

Owner apply order after Phase C: `20261017090000_has_role_admin_superset.sql` → `20261017091000_admin_aggregates_journey_audit.sql` → `20261017092000_store_safe_delete_and_audit.sql` (dry-run, `lock_timeout 8s`, BEGIN/COMMIT, re-read catalog).
