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
