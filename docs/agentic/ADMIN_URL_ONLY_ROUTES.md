# Admin routes that exist but have no menu entry

Written 2026-10-29 for 026 T042, after the owner asked for "no hidden things" in the admin
console. The rule is not "delete everything unlisted" — a route that a human opens from a row,
a link or a bookmark is a legitimate hidden route, and `ADMIN_NAV_HIDDEN` in `src/routes/admin.tsx`
is where those are declared with a written reason. `022-c3-a-admin-nav-coverage.test.ts` enforces it.

## The five that are outside the admin shell

These live in `src/routes/_authenticated/admin.*.tsx`, not in `src/routes/admin.*.tsx`. They
therefore render **without** the admin sidebar and are reachable only by URL. They are engineering
diagnostics, not owner-facing screens.

| URL | File | What it is |
|---|---|---|
| `/admin/debug-clubs` | `_authenticated/admin.debug-clubs.tsx` | Developer dump of club records |
| `/admin/debug-serverfn` | `_authenticated/admin.debug-serverfn.tsx` | Developer check of a server function's response |
| `/admin/rpc-errors` | `_authenticated/admin.rpc-errors.tsx` | Recent RPC errors for support triage |
| `/admin/sw-errors` | `_authenticated/admin.sw-errors.tsx` | Recent service-worker errors for support triage |
| `/admin/uk-seo` | `_authenticated/admin.uk-seo.tsx` | UK SEO coverage check |

They are **not** added to `ADMIN_NAV_HIDDEN`: that map requires a matching `src/routes/admin*`
file, and `022-c3-a-admin-nav-coverage.test.ts` fails on an entry it cannot resolve. This note is
the record instead.

If any of them becomes owner-facing, move the file under `src/routes/admin.*.tsx` (same URL, gains
the shell) and regenerate `routeTree.gen.ts` — do not add a nav entry for a file that has no shell.

## The one that is linked but also outside the shell

| URL | Linked from |
|---|---|
| `/admin/notifications/hitpay-simulator` | `src/routes/admin.notifications.monitoring.tsx:747` |

Sandbox-only HitPay simulator. Reachable, so not hidden in the sense that matters.
