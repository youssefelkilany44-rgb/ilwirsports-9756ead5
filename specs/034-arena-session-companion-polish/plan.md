# Plan 034 — Phases A/B/C/D
## A — audit and architecture
Baseline commit 3a9225eab; preserve latest bot commits. Read Spec 033 and main guards. Standalone staff route is React local state, session Arena has server state: never coalesce. MDN: CSS orientation reflows; screen.orientation.lock is limited. Existing SW offline.html fallback cannot reload Arena fully offline.
Design choice: eight primary tabs at 44px need horizontally scrollable bar at 320px; never shrink targets. Store connector is currently internally failing; leave prices untouched. Weather uses venue Open-Meteo hourly values; mosque data must come from verified provider.
## B — implementation
Public standalone component/route plus staff alias, home and primary tab, responsive scoreboard and offline cache. Active companion topic actions and useful voice errors. Two-letter visual team names with full accessible name. Dimensional mosque marker and timestamped journey/session rain UI. Canonical session names and permissions, local vs synced bookkeeping.
## B2 — 8 Nov annotations, risk-ordered live-safe patch
1. Prefer read-only provenance and pure helpers before UI edits. For My Sessions isolate history entitlement failures without weakening history access; render grouped-query error/retry, test hosting/active.
2. For avatars compare original versus Supabase transformed pixel framing and rendered container sizes. Preserve original uploads and all membership effects; scope any image fix to the proven rendering boundary.
3. Wind direction comes only from current Open-Meteo wind_direction_10m, an optional nullable field, with 0..360 validation. Keep existing speed and unavailable state.
4. Phone contact is a privacy review gate: host-only payment access ≠ permission to share player phone numbers. Require evidenced opt-in to direct host contact rather than recycling consent to platform transactional WhatsApp. Existing Chat remains available.
5. Existing mosque source and map stay unchanged unless a reproducible provider bug is established. Manage Sheet fixes stay local to menu/editor, no universal modal redesign.
6. Unit + source contracts, explicit negative controls, 375px browser, strict release guard, no live money/roster/profile mutations and no local production build.

## C — integration QA
TDD source tests, TypeScript, session-core-contract 39 assertions if touched, responsive Chrome 320/375/493/1280 portrait+landscape, offline boot/reload, real mobile audio where available; isolated account deep-link and host/staff sandbox workflows; no customer financial mutations. Diff review and normal pre-push guard; never local production build unless specifically requested.
## D — release
Fetch origin/main, preserve bot migrations, fast-forward only, guarded GitHub push/PR. Explicit Lovable deploy_project, compare editor/main/custom domain SHA, probe root/store/sessions/about 10x each under 5 sec, run live-smoke and evidence matrix. No complete claim while P0 unverified.
