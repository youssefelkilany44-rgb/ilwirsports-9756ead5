# Release diagnostic: publish 46ca6e29 (SHA f8e2e97)

## Finding: the publish finished

- Live site checked at 11:33 UTC: `/`, `/padel-malaysia` and `/version.json` on https://ilwirsports.app all return HTTP 200 with `x-deployment-id: psr2.46ca6e29-1fe7-48b1-a934-25f36a7e3e54.*`. That ID matches request 46ca6e29.
- The publish settings say the site was last published at 2026-11-21 11:32:01 UTC. They also say nothing saved is waiting to go live.
- The project checkout's latest commit is `f8e2e97f7b59b7b073c85d47b4122dda9955c7d3`.
- The auth guard (revision guard in the preview sign-in storage) is still in that checkout.
- The old `psr2.8f7bc1f7` responses you saw came from before the switch finished at 11:32. The publish took longer than 4 minutes, but it did not fail.

## Not proven

- `/version.json` still says `build: "unknown"`, with an old timestamp and an `edit/...` branch name. So it cannot prove which commit is live. The deployment ID proves this exact publish is serving, but not which commit was built.
- I could not see any build or publish logs or error codes, and none are needed now.

## Safe next steps (owner, no new publish)

1. Check by behaviour: compare the copy on `/padel-malaysia` and `/` with the R244 text. If R244 copy shows, R244 is live.
2. Run `node scripts/live-smoke.mjs` against the live site. Test the Android `/auth/callback` sign-in for the R240 fix.
3. Don't publish again. Re-publishing the same commit adds risk and fixes nothing.
4. Follow-up for later: make `/version.json` report the real commit, so future releases can be checked without guessing.
