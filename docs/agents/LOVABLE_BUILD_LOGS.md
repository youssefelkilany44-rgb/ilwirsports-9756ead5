# Reading a Lovable build failure

Written 14 Dec 2026, after four LES removal attempts were blamed on the router when the
real cause was a three-character syntax slip in a shared file.

## The UI does not show it

The project panel shows only "Build unsuccessful" per commit, and its "Before you publish /
Fix build errors" gate is unreliable in both directions. Neither is a source of truth. The
served `data-commit-sha` is the only proof that a publish landed.

## Where the log actually is

The app talks to `https://api.lovable.dev` with a bearer token. To read the build API from
inside a signed-in browser session:

1. Open the project page in the cloud browser.
2. Install a fetch tap that records the `Authorization` header on `api.lovable.dev` calls,
   then click any commit's **Details** button (it calls
   `/projects/<projectId>/commits/<sha>/diff`, which supplies the header).
3. Use that header for the calls below.

Endpoints, measured on project `30f83fcd-12f5-4c50-9ee3-df47d5332543`:

| Path | Result |
| --- | --- |
| `GET /projects/<id>/build-runs?limit=200` | 200 - `{runs:[...]}`, newest first, ~200 runs back to 11 Dec |
| `GET /projects/<id>/build-runs/<runId>` | 200 - the run, including `result.targets[].failure_summary` |
| `GET /projects/<id>/build-runs/<runId>/events` | 200 - **the diagnostic lives here** |
| `GET /projects/<id>/build-runs/<runId>/logs` | 404 |
| `GET /projects/<id>/build-runs/<runId>/diagnostics` | 404 |
| `GET /projects/<id>/commits/<sha>/diff` | 200 - the commit's file diffs |

Each run carries `commit_sha`, `flow` (`preview` or `deploy`), `status` and `created_at`, so
filter by sha prefix. A failed run emits a `diagnostic` event:

```json
{"type":"diagnostic","payload":{"category":"build","code":"exit_status_1",
 "file_path":"src/lib/tabs-auth-guard.ts","line":52,"column":2,
 "message":"build failed with exit status 1: [plugin vite:esbuild] ... ERROR: Unexpected \")\" ..."}}
```

Two diagnostics usually appear per failure: a `typecheck` one with no file (the `tsc` line)
and the `vite:esbuild` one that names the file, line and column.

## What the four failures actually were

`ee95f53db`, `32b19204d`, `17d85e070` and `ddc642f42` all died on
`src/lib/tabs-auth-guard.ts(52,3): error TS1109: Expression expected` - the LES lines were
deleted from `isCommerceBrowsePath()` leaving a trailing `||` before `)`. Nothing to do with
route files or the generated router tree.

## The rule that follows

When a build fails twice with the same commit shape, read the diagnostic before forming a
second hypothesis. Four attempts each treated the failure as new information about routing;
the log was one API call away and said the same thing every time.
