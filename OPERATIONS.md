# Operations

## Committing a large file through the GitHub web editor

The web editor cannot take a large file through the usual path. Both of these fail:

- Bulk-filling the editor field times out at about 21 seconds on a 186KB file (`src/components/store/ProductDetail.tsx`). The tab is reported busy and the content never lands.
- The "Upload files" page rejects the same file with "Something went really wrong, and we can't process that file."

What does work, byte-verified twice on 2026-12-15 (commits `f2b4544d` and `27df9ed3`):

1. Open `https://github.com/<owner>/<repo>/edit/main/<path>` in a browser signed in to GitHub, and wait until `.cm-content` is visible.
2. Focus `.cm-content`, select all of its contents with a DOM Range, then dispatch a synthetic `paste` event carrying the whole file as `text/plain` in a `DataTransfer`.
3. Confirm the event was handled (the dispatch returns `false`), then use the normal Commit changes dialog: fill the summary, click Commit changes.
4. Verify by fetching `https://github.com/<owner>/<repo>/raw/main/<path>` and comparing the SHA-256 of those bytes with the local file. Both commits above matched exactly.

Why this matters: `src/lib/i18n.tsx` is about 640KB, which is why edits to it have stalled. The same steps should work there, and the same hash check settles whether they did. Do not confirm by eye, and do not fall back to the repository write API: commits go through the web editor.

## Deploying

- **Batch publishes.** Every publish replaces the hashed asset files, so a phone that already has the app open loses any route it has not visited yet: the lazy chunk it asks for no longer exists and the route's error boundary fires. A deploy is not free even when the code is correct. Accumulate fixes and publish them together, at a time the app is unlikely to be in use, rather than serving each one as it lands.
- **When a route errors for someone else but not for you, check the asset before the query.** A 404 on a hashed chunk looks identical to a broken component from the user's side, and the difference decides whether the answer is "reload" or "roll back". Fetch the chunk the route needs first. On 2026-12-15 three publishes in forty minutes made the Store tab fail for a user mid-session while it loaded cleanly for us; the chunk the old build had been serving returned 404.

## Checking a deployment

**When a check surprises you, first ask what it actually measured.**

- **A rendered page is not the response.** Put a cache-buster on every fetch, on both the crawler path and the browser path, and read status, robots and canonical from the raw response. On 15 December both paths served stale HTML within the same minutes and produced two false findings in one afternoon.
- **A commit sha on the wrong route proves nothing.** Read it from the route that actually renders the thing you are checking; a sha from a page served by a different deployment answers a question you did not ask, and at the edge it also lags per route - /store kept serving the previous deployment's sha for twelve minutes after a publish while /settings/account already served the new one. Read the sha on the route whose change you care about.
- **A page that renders correctly can be a 404 at the origin.** Compare a cache-busted request against a plain one; a new x-deployment-id on the working pages and no deployment id at all on the failures is the tell. That was the article outage: two hours of origin 404s masked by CDN cache.
- **One browser profile's state is not the account's state.** Before reporting an account signed out or a credential lost, check the same site on a second browser configuration. On 16 December a GitHub session was reported lost from a profile that was never signed in, while another configuration held a working session the whole time; the account was fine and the report was wrong.
- **Do not sign out of an account that a shared browser profile depends on while testing sign-out.** A server-side sign-out is account-wide, not profile-wide: one sign-out test on ilwirsports.app logged out every browser profile holding that account, including other lanes' profiles. Walk sign-out last, on a throwaway account, never on an account other lanes depend on.
