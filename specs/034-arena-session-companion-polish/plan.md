# Plan 034 — Phases A/B/C/D
## A — audit and architecture
Baseline commit 3a9225eab; preserve latest bot commits. Read Spec 033 and main guards. Standalone staff route is React local state, session Arena has server state: never coalesce. MDN: CSS orientation reflows; screen.orientation.lock is limited. Existing SW offline.html fallback cannot reload Arena fully offline.
Design choice: eight primary tabs at 44px need horizontally scrollable bar at 320px; never shrink targets. Store connector is currently internally failing; leave prices untouched. Weather uses venue Open-Meteo hourly values; mosque data must come from verified provider.
## B — implementation
Public standalone component/route plus staff alias, home and primary tab, responsive scoreboard and offline cache. Active companion topic actions and useful voice errors. Two-letter visual team names with full accessible name. Dimensional mosque marker and timestamped journey/session rain UI. Canonical session names and permissions, local vs synced bookkeeping.
## C — integration QA
TDD source tests, TypeScript, session-core-contract 39 assertions if touched, responsive Chrome 320/375/493/1280 portrait+landscape, offline boot/reload, real mobile audio where available; isolated account deep-link and host/staff sandbox workflows; no customer financial mutations. Diff review and normal pre-push guard; never local production build unless specifically requested.
## D — release
Fetch origin/main, preserve bot migrations, fast-forward only, guarded GitHub push/PR. Explicit Lovable deploy_project, compare editor/main/custom domain SHA, probe root/store/sessions/about 10x each under 5 sec, run live-smoke and evidence matrix. No complete claim while P0 unverified.
