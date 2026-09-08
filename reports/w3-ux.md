# W3 UX/browser matrix — root (2026-09-08, tip `0cea703b5` + probe-script edit)

Worker D never delivered (wedged dev server, no commits); root ran the lane.
`scripts/wave2-ux-probe.mjs` now takes `PROBE_BASE`/`PROBE_OUT`/`PROBE_ROUTES`/`PROBE_VPS`.

## Matrix (warm server, system Chrome, `test-results/w3-ux/`, 42 PNGs + JSON)

6 routes × 7 viewports (320/360/375/390/430/768/1280): **42/42 navigations OK,
0px overflow everywhere, 0 pageerrors.** Only console entries: the known
guest-401s on `/compete` + `/clubs` (personalized `getMy*`/`listMy*` queries
correctly refusing logged-out callers while public headings render —
classified fail-closed-correct in Wave-1, unchanged).

Lane verdict: no measured mobile layout defect on public routes at any width.
Auth-walled flows (checkout success, admin, join wizards) remain BROWSER_LOCAL
unwalked for logged-in states — needs credentials, recorded as NOT PROVEN.
