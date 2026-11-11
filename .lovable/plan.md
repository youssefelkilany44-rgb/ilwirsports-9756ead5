# Spec036 release diagnosis (read-only, 21:55 UTC 11 Nov)

## Findings
- Deploy b2f7f0f3 is now LIVE. ilwirsports.app (both /version.json and the review page) returns `x-deployment-id: psr2.b2f7f0f3-12fb-4ff3-b79c-528ab6c1c1f5...`. The earlier psr2.a178bd6c header was the previous release, before b2f7 finished.
- The source at 6ac14ac4c has the clean heading: a Trophy icon plus "Vote for session MVP". The broken emoji text isn't in the code.
- The review page HTML doesn't contain the heading, so it's drawn in the browser after load. If you still see the broken text, your browser or the installed app is running an old saved copy (offline cache), not the live server.
- /version.json still says `build: unknown` and names an old edit branch, so the exact SHA can't be proven from the site. Only the deployment ID can.

## Next steps (no code changes)
1. On the affected device: close the app fully, hard-refresh or open a private window, then reload the review page and Arena.
2. If the broken heading persists: clear site data for ilwirsports.app (this removes the offline cache), then retest.
3. Test offline Arena only after one online load of the new release, so the new offline copy is saved first.
4. Do not start another deploy. Let the pending protected-hook commit land on its own.

## Not verified
- Exact live SHA (version stamp missing). Publish queue status can't be read from here. Rendered heading on a real device.
- Follow-up (needs approval later): stamp the commit SHA into /version.json at build time.
