# PIP 01 — Auth, Profile, Onboarding & i18n
Pairs with prds-v2/01-auth-profile-i18n.md · Version 2.0 · 2026-10-17
Plan only: no application edits, migrations, provider changes, credentials, git staging or Publish performed.
Paths are relative to D:/app/ilwirsports2/_codex_work/phase-c-0929/.

## 0. Summary (phases at a glance table: phase | goal | FRs | release | exit criteria | owner gate)
| Phase | Goal | FRs | Release | Exit criteria | Owner gate |
|---|---|---|---|---|---|
| P0 | Freeze evidence and consumer inventory | AUTH-FR-01..14 | 021 planning | Actual route/store imports recorded | None |
| P1 | Request-owned root locale cutover | AUTH-FR-01..04/13 | 021 | Real root SSR/hydration/concurrency pass | Publish later |
| P2 | Preserve auth and consent recovery | AUTH-FR-05/06/14 | 021 verification | Bare callback bounded, no consent hijack | Approved QA/provider session |
| P3 | Prove existing identity; implement only next-approved work | AUTH-FR-07..13 | next 023 | Manifest/profile/privacy evidence, optional schema approved | Scope and migration approval |
| P4 | Publish-bound acceptance | AUTH-FR-01..05/13/14 | 021 | Seven-locale runtime matrix and no identity leakage | Owner Publish + QA session |
- 021 must not absorb the six-step onboarding redesign, profile schema additions or companion work merely because they share a file.
- Companion/connect user flows and ORL C1/C2/D2/D4/K1/K2 remain in PIP 11.

## 1. Preconditions & assumptions (what must already be true; probes to confirm each)
- Read PRD 01 sections 10/12/18 before implementation; preserve its explicit locale conflict policies.
- Confirm HEAD with git rev-parse HEAD and record dirty state; e9d1a328 is recorded baseline, not automatically the current deployed build.
- Read src/lib/i18n.tsx:6907-6923 and src/routes/__root.tsx:451 to confirm the singleton and rehydration call still exist before patching.
- Search all production useLocaleStore imports and .getState/.persist uses; record exact files before choosing the cutover shape.
- Check $locale route registry versus the seven UI languages; do not assume all regional entries have translated UI dictionaries.
- Confirm root framework serialization and request-context API from installed code; never call getRequest at module import.
- Confirm there is no preferred UI locale column using both preferred_locale/ui_locale and language/locale searches; do not reuse consent language.
- Verify /signup and onboarding aliases against route source, not older PRD prose.
- Record existing tsc/test failures as baseline; do not “repair” unrelated dirty files or generated files.
- QA accounts permitted are QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3; Pro is BLOCKED.
- QA credentials/session export stay outside repository; no password or token enters plan, screenshots or logs.
- No backend replacement: preserve TanStack Start, React, Supabase and Cloudflare boundaries.

## 2. Phases (ordered; each phase)
### Phase P0 — Establish executable baseline
- Goal: pin the real root boundary and trace original ledger IDs before editing; FRs covered AUTH-FR-01..14; Release 021 planning.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 0.1 | Inventory production locale consumers | src/lib/i18n.tsx; src/routes/__root.tsx; src/components/settings/LanguageSettings.tsx; src/routes/$locale.tsx | Record every imported state accessor and distinguish pure translate calls | Proposed src/test/021-locale-consumers.test.ts; npx vitest run src/test/021-locale-consumers.test.ts | search-first; engineering-i18n-engineer |
| 0.2 | Reproduce production root failure | src/test/rtl-locale-ssr-hydration.test.tsx; src/routes/__root.tsx | Keep factory tests but add actual root path, absent storage and differing requests | Proposed src/test/021-root-locale.test.tsx; npx vitest run src/test/021-root-locale.test.tsx | react-testing; testing-reality-checker |
- Data/migration: none; this phase must not create locale columns or alter provider settings.
- Exit: baseline reproduction distinguishes English text/RTL attributes from correct translated SSR; no test can pass solely by injecting a factory locale.
- Rollback: documentation/test-only patch can be reverted by explicit path, preserving unrelated work.
- Risk: mocking useI18n or translate would invalidate the reproduction; prohibit both in the root-parity tests.
### Phase P1 — Replace singleton with request-owned provider
- Goal: bind language to the request and first client tree; FRs AUTH-FR-01..04/13; Release 021.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 1.1 | Add pure resolution contract | Proposed src/lib/locale-resolution.ts; src/lib/locales.ts | Resolve supported route, cookie, available profile, weighted header and fallback; invalid cookie follows PRD policy | Proposed src/test/021-locale-resolution.test.ts; npx vitest run src/test/021-locale-resolution.test.ts | engineering-i18n-engineer; react-patterns |
| 1.2 | Seed root before descendants | src/routes/__root.tsx; src/lib/i18n.tsx | Serialize validated locale/dir/source from request loader; allocate provider per root instance | Proposed src/test/021-root-locale.test.tsx; npx vitest run src/test/021-root-locale.test.tsx | frontend-patterns; react-testing |
| 1.3 | Remove singleton entry points | src/lib/i18n.tsx; src/components/settings/LanguageSettings.tsx; src/routes/$locale.tsx | Replace all inventoried consumers with context or explicit locale; delete global rehydrate and attribute effects | Proposed src/test/021-locale-consumers.test.ts; npx vitest run src/test/021-locale-consumers.test.ts | coding-standards; security-review |
| 1.4 | Preserve navigation intent | src/components/seo/PageLocaleSwitcher.tsx; src/routes/$locale.tsx | Use only real translated twins; deep link never persists choice; explicit selection updates cookie and actual route | Proposed src/test/021-locale-navigation.test.tsx; npx vitest run src/test/021-locale-navigation.test.tsx | engineering-frontend-developer; accessibility |
- Inventory-generated exact consumer list from P0 is a prerequisite to 1.3; do not pretend the four named entry files exhaust all consumers.
- Do not export a singleton compatibility hook that silently falls back outside the provider.
- Non-React server functions accept locale explicitly; pure dictionaries may remain module constants, request state may not.
- Cookie/localStorage must not rehydrate a different first-client state over serialized SSR.
- Profile language stage is omitted until next schema exists; this is an honest capability boundary, not a fabricated query.
- Data/migration: no database changes for baseline 021; response caching must be private or correctly language-keyed.
- Exit: seven languages render matching text/lang/dir and 50 mixed concurrent renders produce zero contamination.
- Negative control: temporarily use one shared store in the test fixture; concurrency/root tests must fail, then restore intended code.
- Rollback: revert the whole locale cutover atomically, not half its consumers; do not deploy mixed provider/singleton state.
- Risk: alias routes can render market metadata in a language unsupported by dictionaries; test this explicitly.
### Phase P2 — Verify recovery, consent and return routes
- Goal: prove existing protections without broad auth redesign; FRs AUTH-FR-05/06/14; Release 021 verification.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 2.1 | Exercise real callback timing | src/routes/auth.callback.tsx; src/lib/oauth-callback-session.ts | Verify bare/payload/error paths separately; modify only reproduced regression | Proposed src/test/021-auth-recovery.test.tsx; npx vitest run src/test/021-auth-recovery.test.tsx | react-testing; security-appsec-engineer |
| 2.2 | Exercise consent exclusions | src/components/legal/LegalConsentGate.tsx; src/routes/login.tsx | Verify recovery routes, stale modal cleanup and idempotent agreement record | Proposed src/test/021-consent-recovery.test.tsx; npx vitest run src/test/021-consent-recovery.test.tsx | security-review; testing-api-tester |
| 2.3 | Preserve local redirect allowlist | src/lib/redirect-allowlist.ts; src/routes/onboarding.phone.tsx | Test external/protocol-relative/malformed destinations and settings resume | Proposed src/test/021-auth-redirects.test.ts; npx vitest run src/test/021-auth-redirects.test.ts | security-review |
- Data/migration: none; email confirmation, provider account linking and CSRF settings require separate owner/security approval.
- Exit: bare callback exits ≤5s; reset/forgot/login/callback show no consent modal; unsafe redirects never leave allowed origin.
- Rollback: bounded regression fix only; never remove existing callback token scrub or preview-auth A-B-A guard.
- Risk: valid callback gets longer budget than bare callback; a universal 1500ms timeout would create a new sign-in failure.
### Phase P3 — Identity/localization follow-on
- Goal: verify existing screens now and implement only separately approved next work; FRs AUTH-FR-07..13; Release next 023-identity-localization.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 3.1 | Preserve manifest/resume authority | src/lib/onboarding-manifest.ts; src/routes/onboarding.tsx | Test six steps and server completion, split later simplification proposal from regression | Proposed src/test/023-onboarding-authority.test.tsx; npx vitest run src/test/023-onboarding-authority.test.tsx | react-testing; design-ux-architect |
| 3.2 | Prove safe profile editing | src/routes/settings.account.edit.tsx; src/lib/account.functions.ts | Keep private RPC and changed-field patch; auth change invalidates identity-bound state | Proposed src/test/023-profile-private-edit.test.tsx; npx vitest run src/test/023-profile-private-edit.test.tsx | security-review; react-testing |
| 3.3 | Prove profile navigation/invites | src/routes/_tabs.profile.tsx; src/routes/u.$handle.tsx | Test Settings/theme reachability, current-session share and allowed public rating equality | Proposed src/test/023-profile-identity.test.tsx; npx vitest run src/test/023-profile-identity.test.tsx | browser-qa; testing-accessibility-auditor |
| 3.4 | Add approved language persistence | Proposed supabase/migrations/20261018091000_profile_ui_locale.sql; proposed src/lib/locale-preference.functions.ts; src/components/settings/LanguageSettings.tsx | Nullable checked ui_locale, self-only authenticated write, explicit cross-device opt-in | Proposed src/test/023-locale-preference.test.ts; npx vitest run src/test/023-locale-preference.test.ts | database-migrations; security-review |
- Migration filename is a reserved proposal only; recheck ordering/collision before authoring in next spec.
- Data/migration: forward-only/idempotent, lock_timeout ≤8s; owner applies after rolled-back dry run and grant review.
- No backfill from legal_accepted_language; no public language/profile disclosure or worship-derived personalization.
- Exit: each A01–A17 screen has measured six-state/375px/desktop/RTL/AA artifacts; deferred items retain explicit ledger mapping.
- Rollback: disable only newly approved sync writes; retain preference data and existing public/private grants, no destructive down migration.
- Risk: broad UI polish can hide a correctness regression; review state behavior before visual approval.
### Phase P4 — Bound release evidence to published build
- Goal: obtain distinct source/deployment/browser evidence; FRs AUTH-FR-01..05/13/14; Release 021 acceptance.
| # | Work item | Files (exact paths) | Change shape (1–3 lines) | Test (new file name + command) | Skill / expert / plugin |
|---|---|---|---|---|---|
| 4.1 | Add acceptance matrix | Proposed e2e/021-auth-locale.spec.ts; proposed specs/021-trust-admin-mcp-closure/evidence/auth-locale.md | Capture first HTML, hydration errors, route navigation and mixed-cookie requests | Proposed src/test/021-locale-matrix.test.ts; npx vitest run src/test/021-locale-matrix.test.ts | e2e-testing; testing-evidence-collector |
- Exit: owner-published build identity recorded, guest and approved signed-in evidence separated; BLOCKED cases remain BLOCKED.
- Rollback: owner-controlled republish of prior accepted build; report RTL acceptance withdrawn if provider repair is rolled back.
- Risk: build unknown cannot certify exact SHA; retain deployment fingerprint as diagnostic evidence, not exact-SHA proof.

## 3. Dependency graph (which phases/areas block which; mermaid allowed)
- P0 → P1 → P2 → P4; P3 is a separately gated next release and is not a prerequisite to the baseline locale fix.
- P1 → PRD 02 Home first paint, PRD 11 messaging locale, PRD 12 Deen direction and broader admin RTL.
- PRD 11 connector/companion work consumes AUTH-FR-14 identity and AUTH-FR-04 locale; no duplicate consent engine.
- PRD 12 privacy exclusion blocks any analytics rework that would emit Deen page events.

## 4. Verification plan (unit → contract → live Phase D lane; which QA account: QA_ADMIN/QA_ADMIN2/QA_PLUS/QA_FREE/QA_FREE2/QA_FREE3; Pro = BLOCKED)
- Unit: pure resolver cases for cookie/header/deep-link/profile conflicts, unsupported language and invalid input.
- Contract: real root SSR and hydrateRoot; no mocked translator/provider; two overlapping requests and 50-request mixed-language lane.
- UI: all A01–A17 at 375x812 and ≥1024px, light/dark, Arabic/Urdu plus seven-locale string smoke; capture reading/focus order and scrollWidth.
- Auth: guest recovery, QA_FREE setup/profile, QA_PLUS tier display; QA_ADMIN/QA_ADMIN2 only for authorized admin crossover; QA_FREE2/3 identity-switch control.
- Live: owner-approved storageState/session only; bare callback is safe read-only; real signup/provider writes require explicit approval.
- Pro scenarios remain BLOCKED; do not substitute an admin account as Pro proof.
- Existing focused tests include src/test/rtl-locale-ssr-hydration.test.tsx; run one file at a time, preserving actual exit codes and skips.
- Run node_modules/.bin/tsc --noEmit; never npm run typecheck/build, npm run build or vite build locally.
- No test success substitutes for browser/RLS/provider evidence; attach failed controls and unrun cases, not just pass counts.
- Stage explicit paths only if later authorized; never stage src/routeTree.gen.ts or public/version.json.

## 5. Owner gates & decisions needed before each phase
- Before P1: no new business decision needed for request isolation; do not use “which locale?” as an excuse to retain a singleton.
- Before P2 live: approved QA sign-in mechanism and provider test scope; email confirmation/CSRF changes separately authorized.
- Before P3: next-spec approval, explicit preference-storage consent and migration application; /ar alias policy remains genuinely open.
- Before P4: owner Publish, deployed identity, QA sessions and available browsers/devices.
- No migration apply, Publish, credential swap or Lovable-agent message is authorized by this PIP.

## 6. Effort & sequencing (S/M/L per work item; RICE for v2 items)
- 0.1 S, 0.2 M; 1.1 M, 1.2 L, 1.3 L, 1.4 M; 2.1 M, 2.2 M, 2.3 S; 3.1 M, 3.2 M, 3.3 M, 3.4 L; 4.1 M.
- Sequencing prioritizes root correctness before presentation; do not split the provider/consumer cutover across published versions.
- RICE for next profile-language sync: Reach UNVERIFIED, Impact medium, Confidence source-supported/usage-unmeasured, Effort L; no fabricated numeric score.
- RICE for next onboarding simplification: Reach UNVERIFIED, Impact hypothesis, Confidence requires research, Effort L; preserve existing manifest until approved.
- Planned skills above are recommendations, not a claim they were invoked during documentation authoring.
- Completion report must include DID / EVIDENCE / NOT DONE / NEXT and independently state local, deployed, DB, browser, auth-provider and notification proof.
