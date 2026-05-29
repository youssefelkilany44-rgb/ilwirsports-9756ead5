# Transfer-Proof Build System for ILWIR SPORTS

Goal: scripts, workflows, and PWA assets keep working after repo transfer, fork, rename, org migration, or workspace move — with zero hardcoded identifiers and loud failures.

## Scope

This is infrastructure-only. No changes to app UI, auth, OTP, branding, or business logic.

## 1. Repo-root & path auto-detection

Replace any reliance on a fixed workspace path with a small shared bash helper, `scripts/lib/detect-paths.sh`, sourced by every script:

- `ROOT` = `git rev-parse --show-toplevel` (fallback: `cd "$(dirname "$0")/.." && pwd`).
- `WEB_DIR` = read `webDir` from `capacitor.config.ts` via a tiny Node one-liner (`node -e "import('./capacitor.config.ts')…"` via `tsx`), fallback to `dist/client`.
- `ANDROID_DIR` = `$ROOT/android`, `IOS_DIR` = `$ROOT/ios`.
- `SOURCE_ICON` = `$ROOT/public/icon-1024.png`.
- `GIT_REMOTE_URL` = `git config --get remote.origin.url` (parsed to `OWNER`/`REPO` only for log output — never used as a code path).
- `BRANCH` = `${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}`.

No script references `ilwirsports-70948ebc`, a workspace UUID, an org name, or a hardcoded `/home/runner/...` path.

## 2. Strict self-healing preflight

New `scripts/preflight.sh` runs at the top of every build/regen script. Each check fails loudly with a clear remediation line. No `|| echo skipped` anywhere.

Checks (in order):

1. Node >= 22 (`node -v`); fail with "Install Node 22+ — see .nvmrc".
2. npm cache OK, deps installed (`npm ci` if `node_modules` missing or stale vs `package-lock.json`).
3. `@capacitor/cli`, `@capacitor/core`, `@capacitor/android`, `@capacitor/ios` versions aligned (same major); print versions.
4. `public/icon-1024.png` exists and is ≥1024×1024 (via `file` or `identify` if available, else size check).
5. `public/manifest.webmanifest` exists and is valid JSON.
6. Web build present: `$WEB_DIR/index.html` exists. If not, run `npm run build` and re-check.
7. Splash source `assets/splash.png` exists or is regenerable from `public/icon-1024.png`.

Output uses a consistent `✗ FAIL: <what> — <how to fix>` format and `exit 1` on any failure.

## 3. Native platform bootstrap (Android + iOS)

In `scripts/regen-app-icons.sh`, replace the current platform block with:

- Android branch (when `--build-android` or `--build-all`, or default on Linux CI):
  - If `$ANDROID_DIR` missing → `npx cap add android` (unguarded; `set -euo pipefail` halts on real error).
  - Assert `$ANDROID_DIR` now exists.
  - `npx capacitor-assets generate --android --assetPath "$ASSETS_DIR" …`
  - `npx cap sync android`
  - Assert `$ANDROID_DIR/app/src/main/assets/capacitor.config.json` exists.
- iOS branch (when `--build-ios` or `--build-all`, macOS only): same pattern with `cap add ios`, `--ios`, `cap sync ios`, assert `ios/App/App/capacitor.config.json`.

No swallowed errors. No `|| true`. No `|| echo`.

## 4. GitHub Actions workflow hardening

`.github/workflows/regen-app-icons.yml`:

- `node-version: "22"` driven by `.nvmrc` (`node-version-file: .nvmrc`) so future Node bumps are one-line.
- Use `${{ github.workspace }}` everywhere — never a literal path.
- Job env: `NODE_OPTIONS=--max-old-space-size=8192`, `GRADLE_OPTS=-Xmx6g -Dorg.gradle.jvmargs=-Xmx6g`.
- Upload paths use `${{ github.workspace }}` + relative globs (already correct).
- Concurrency group keyed off `github.workflow + github.ref` so transfers don't collide.
- No references to repo name, owner, or org.

Add `.nvmrc` with `22` so local dev, CI, and Capacitor CLI agree on Node.

## 5. PWA: dynamic manifest & cache versioning

- `public/manifest.webmanifest` stays static for the fields iOS/Android pin at install (`id`, `start_url`, `scope`, `display`, `name`).
- Cache-buster: existing `date +%s` rewrite of `?v=…` in `__root.tsx` and manifest icon URLs stays — already transfer-agnostic.
- Add a tiny `scripts/bump-version.sh` that writes `public/version.json` (`{ "build": "<git sha or timestamp>" }`) at build time so the app can detect new deploys without hardcoded version strings.
- Service worker: project is currently manifest-only (per PWA policy in this stack). Do NOT add a new service worker. If `public/sw.js` exists as a kill-switch, keep it; otherwise skip.

## 6. Admin-driven icon regen (no manual editing)

App-side (frontend):

- Add `src/routes/_authenticated/admin.app-icon.tsx` (admin-gated via existing `has_role('admin')` check).
- Upload field accepts a square PNG ≥1024×1024 → uploads to Supabase Storage bucket `app-assets/icon-1024.png` (private; admin-only RLS).
- "Publish" button calls a server function that:
  - Downloads the uploaded icon.
  - Commits it to `public/icon-1024.png` via the GitHub API using a repo-scoped fine-grained token stored as the secret `GITHUB_APP_ICON_TOKEN` (owner/repo discovered from `git config` at workflow time, not hardcoded in the function — function reads `GITHUB_REPOSITORY` env injected by the workflow when triggered, or accepts `{owner, repo}` from the admin form for one-off transfers).
  - Triggers the `regen-app-icons.yml` workflow via `workflow_dispatch`.

This keeps the admin flow fully transfer-proof: the only thing that changes after a transfer is the value of `GITHUB_APP_ICON_TOKEN` and (optionally) the admin form's `{owner, repo}` default, which is auto-populated from the current `git remote` shown in the admin UI.

Android/iOS/PWA icons all regenerate from the same `public/icon-1024.png` via `@capacitor/assets generate` + the existing cache-buster — one source of truth.

## 7. Failure diagnostics

Every script and workflow step prints:
- What it tried to do.
- The exact command that failed (bash `trap ERR` printing `$BASH_COMMAND` + line number).
- A one-line remediation hint.

Add `trap 'echo "✗ FAIL at line $LINENO: $BASH_COMMAND" >&2' ERR` to all bash scripts.

## 8. Future-proofing

- `.nvmrc` drives Node version everywhere.
- Capacitor major version pinned by `^` in `package.json` (already true) — preflight check warns if CLI and platform majors drift.
- Android Gradle Plugin / SDK versions live in `android/variables.gradle` (generated by `cap add android`), not hardcoded in scripts.
- iOS deployment target lives in `ios/App/Podfile`, not hardcoded.

## File changes

- New: `.nvmrc`, `scripts/lib/detect-paths.sh`, `scripts/preflight.sh`, `scripts/bump-version.sh`.
- Edit: `scripts/regen-app-icons.sh` (source helpers, run preflight, strict platform branches).
- Edit: `.github/workflows/regen-app-icons.yml` (`node-version-file`, concurrency, no literal paths).
- New: `src/routes/_authenticated/admin.app-icon.tsx` + supporting server function `src/lib/app-icon.functions.ts`.
- New: Supabase migration for `app-assets` storage bucket with admin-only RLS.
- Secret: `GITHUB_APP_ICON_TOKEN` (added via Lovable Cloud secrets, requested from user before admin flow ships).

## Out of scope (call out)

- Adding a full PWA service worker (project policy is manifest-only — see PWA knowledge).
- Auto-publishing the APK to Play Store (still manual; only debug APK is built in CI).
- Cross-org token rotation automation (admin manually rotates `GITHUB_APP_ICON_TOKEN` after a transfer).

## Rollout

1. Land detect-paths + preflight + script hardening + `.nvmrc` + workflow edits (Phase A — purely infra, no user-visible change).
2. Verify a green Android workflow run end-to-end.
3. Land admin icon upload UI + storage bucket + server function + secret (Phase B — requires user to add `GITHUB_APP_ICON_TOKEN`).
4. Smoke-test: admin uploads icon → workflow runs → APK artifact contains new icon.

Approve and I'll implement Phase A first, then pause for the secret before Phase B.
