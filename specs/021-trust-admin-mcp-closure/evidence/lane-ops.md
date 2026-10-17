# Lane OPS — evidence (T056–T059)

Spec 021 · lane OPS · 2026-10-18 · branch `fix/017-launch-blockers` · no push, no Publish.

## T056 — env secret scan (FR-034)

Proof:
- `scripts/env-secret-scan.cjs` reports KEY NAMES only. A violating value is never printed.
- Allow-list = the owner pattern, as written: `*_PUBLISHABLE_KEY`, `*_URL`, `*_PROJECT_ID`, and the one exact Mapbox public token.
- Real repo `.env` (7 keys, names inspected, values never read) passes: `PASS .env`, exit 0.
- `src/test/021-env-secret-scan.test.ts` 5/5 exit 0, against temporary fixtures only. Covers: publishable key passes, `SUPABASE_SERVICE_ROLE_KEY` fails and is named but its value is never returned, `.env.example` excluded, substring lookalikes rejected, comments ignored.
- CI: step inserted in `.github/workflows/push-gate.yml` at index 4, before the diff review. The file parses (9 steps), checked with the repo's own YAML parser.

Limits (not claimed as solved):
- `*_URL` admits any URL-valued key. A credential embedded in a URL is not caught by name alone.
- **OD-10 is not executed here.** `.env` is still tracked in git. The owner decided not to untrack it, so it stays tracked; this lane only ensures it carries no non-public key.

## T057 — CI guard markers (FR-035)

Proof:
- `scripts/review-diff.cjs` R10 now checks **every** marker for each protected file, not just the first. Previously only one marker per file was checked.
- `scripts/pre-push-main-guard.cjs` already lists both markers, so local and server gates agree.
- All three marker strings exist in their source files, so the guard has real targets.
- `src/test/021-ci-guard-markers.test.ts` 4/4 exit 0.

Limits:
- The mutation case (strip a marker, expect `critical`) is proven by string absence in the test, not by running `review-diff.cjs` against a mutated tree. That end-to-end run is still owed.

## T058 — version stamp on a detached HEAD (FR-036)

Proof, run for real:
- A throwaway detached worktree was created at HEAD and `scripts/bump-version.mjs` executed inside it.
- It resolved the branch to `fix/017-launch-blockers` (the containing branch). It did not fail and did not print `HEAD`.
- The git state after the run confirmed it was detached (`HEAD`). The worktree was removed and no residue remains.
- The repo's real `public/version.json` was not touched by the probe.

Limit: this proves branch resolution only. The `quickstart.md` paragraph required by T058 is **not yet written**, so T058 is not ticked.

## T059 — Phase D prompt identity binding (FR-033)

Proof:
- The prompt's identity step now binds three values and records all of them: `x-deployment-id`, the bundle filename and its content hash, and the git SHA of the pushed commit.
- A result that cannot name all three is recorded as unbound and cannot be used as GO evidence.
- The password rule is intact. "Agents never type passwords" is the only password mention; the file has zero token-shaped values.

Limit: the lane list and corrected B/C/E assertions were already present and were not re-derived from the PIP here.

## Skills actually loaded for this lane

| Skill | Invoked how | Applied to |
|---|---|---|
| speckit-implement | Skill tool | Task order and evidence |
| security-secrets-credential-engineer | Skill tool (loaded after the scanner was first written; recorded honestly) | Public-vs-secret line, report names only, leak-from-commit principle |
| github-workflow-automation | Skill tool (loaded after the workflow step was written) | Reviewed; its swarm tooling was not applied to this repo |

## Honest status

- T056: implemented and proven at the source/fixture level; the `*_URL` limit and the still-tracked `.env` are recorded.
- T057: implemented; end-to-end mutation run still owed.
- T058: branch resolution proven on a real detached HEAD; `quickstart.md` paragraph still owed, so **not ticked**.
- T059: identity binding written; not ticked until the lane list is re-checked against the PIP.
