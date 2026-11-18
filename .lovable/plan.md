# R201/R202 publish diagnosis (read-only evidence, 10:18 UTC)

## Evidence
- Live site: `https://ilwirsports.app/` and `/version.json` return 200 with `x-deployment-id psr2.3a364eb1-...` (R200). `ilwirsports-app.lovable.app/` returns 302 to the custom domain.
- `/version.json` reports `build: unknown`, branch `edit/edt-e15e0be5-...`, so it cannot prove a SHA.
- Publish settings: `published_at = 2026-11-18T08:11:57Z` (16:11 MYT), `has_unpublished_changes = true`. **No publish has finished since 16:11 MYT.** Neither R201 (about 16:55) nor R202 (about 18:08) ever went live.
- Source: this editor's checkout is `5ba19192f`. That is `a115f2850` plus two later commits: `46bb379e2` (fix for the route-tree build error from `as never` in `api.store.ticket.$ticketId.ts`) and the regenerated route tree. Local build log now says build OK.
- Security scan: 0 findings in every scanner, so no scan finding blocks publishing. The scans are marked not up to date.
- Visibility is public, so no access setting blocks it.

## Most likely cause (consistent with evidence, not proven)
`a115f2850` had the route-tree build error that was fixed later. Publish runs a clean build, so R201/R202 built from that source would have failed. The live site stays on R200 when a build fails. That matches the R201/R202 timing.

## Not accessible here
None of my tools expose publish job status, error_class, error_message or the hosted publish build log. I can see only preview build records and the publish settings above.
- UI: Publish dialog (top right) → status/error of latest publish; Project Settings → Git for the synced SHA.
- API: the Lovable deployment status endpoint for IDs `5458e061...` and `07ad19a4...`, using a token with project deploy/read access.

## Next step (owner decision, not done)
Push `46bb379e2`/`5ba19192f` to GitHub main (run the pre-push guard first), then click Publish once. After that, confirm a new `x-deployment-id` and run the live smoke tests, including Android `/auth/callback`. Approving this plan starts nothing by itself.
