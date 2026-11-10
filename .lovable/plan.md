# Release diagnosis: e7fb30989 (no changes made)

## Evidence collected (11:29 UTC, 10 Nov 2026)
- Editor checkout HEAD = `e7fb309891addf28b584f1fad0e4a0b76d592e0d`, clean working tree, `public/authors/yusuf-hatem-avatar.jpg` present. Import of the SHA into Lovable is confirmed.
- `https://ilwirsports.app/authors/yusuf-hatem-avatar.jpg` now returns **200, image/jpeg, 11,574 bytes, 240x240 JPEG**. The earlier 404 no longer reproduces. `www.` and `ilwirsports-app.lovable.app` redirect (302) to the main domain, as expected.
- `https://ilwirsports.app/version.json` returns `build: "unknown"`, timestamp `2026-11-09 10:43:07 UTC`, branch `edit/edt-68455348…`. The release stamp is still from a build made the day before, which never had a commit SHA (this matches the build warning "Missing build commit SHA").
- The homepage HTML does not contain "Yusuf Hatem". That proves nothing either way, because the byline only appears on article pages.

## Diagnosis
1. **Import: OK.** The SHA is in the editor.
2. **Deploy: partial or uncertain.** New static files (the avatar) are being served, so at least part of a newer build is live. But version.json is stuck on the Nov 9 stamp with no SHA. The SHA cannot be proven from version.json, so per AGENTS rule 6 the release has to be identified by its behaviour.
3. **Pending edit/deploy IDs.** I can't see `edt-4bf1c867…` or deployment `bfd4090e…` from this sandbox, so their status is UNVERIFIED. The avatar flip from 404 to 200 suggests the deploy finished after you checked.
4. **Known build risk.** The last three builds ran out of memory while packaging the server code. The heap was raised to 12 GB, but no successful publish has been confirmed since then.
5. **Known code blockers in this SHA:** the preview sign-in guard test (`phase-c-hotfix-1004`) fails. The Spec036 review migration `20261109110000` is unapplied and has not been reviewed. Hero generation has no durable queue.

## Safe-to-deploy verdict: YELLOW_RETEST_REQUIRED
The SHA is safe to keep live only if nothing reads the unapplied review migration. Verify these first.

## Proposed next steps (read-only unless you approve)
1. Open an article page live and confirm the new editorial byline appears. This is the behavioural fingerprint.
2. Run `node scripts/live-smoke.mjs` against ilwirsports.app, and probe `/`, `/store`, `/sessions` and `/about` 10 times each.
3. Check the server logs for errors on the new review/hero code paths, which would point to the missing migration columns or functions.
4. Fix the version stamp so future releases are provable: pass the commit SHA into the build. This is a code change and would need separate approval.
5. Decide whether to restore the preview sign-in guard and review/apply the migration before the next publish.
