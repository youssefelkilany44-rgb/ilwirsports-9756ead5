# External blockers (T047)

One row per prerequisite that no local command can satisfy. Each row names the owner action that
unblocks it. Nothing below is marked done.

| # | Blocked check | Exact blocker | Owner / action to unblock |
|---|---|---|---|
| 1 | Live schema probe and any migration | No authorized ILWIR MCP/database path in this session (`mcp__ilwir__*` is not available); REST is not a substitute | Yusuf: open a session with the ILWIR MCP connected and authorize a read-only probe, then a migration only after explicit approval |
| 2 | Marketplace export template comparison | No current TikTok Shop Malaysia or Shopee seller-centre workbook in the repo | Yusuf / ops: provide the current `.xlsx` templates; the export stays `templateStatus: provisional` until then |
| 3 | HitPay sandbox webhook proof | Sandbox checkout/webhook endpoints and secrets are not configured in a reachable environment | Yusuf: configure the sandbox webhook URL and secret, then run one sandbox payment |
| 4 | Wrong-actor and two-account journeys | Only one test identity is available | Yusuf: provide a second test account with a known role |
| 5 | Phase D start | Production `/version.json` does not equal any pushed SHA from this worktree (nothing was pushed) | Release owner: deploy the commit, then compare `/version.json` with the SHA before Phase D |
| 6 | Rendered 375px populated journeys (T045) | Rendered sweep done on 2026-10-30 (`us6-rendered-acceptance.md`); the populated recap needs the service-role key (#11) plus a session with reviews and a story, and a deployed build (#5) for the tap-through | Follows from #1, #5 and #11 |
| 7 | Browser-versus-assistant bench confirmation (T038) | Needs both a deployed browser and a live MCP registration | Follows from #1 and #5 |
| 8 | FCM behaviour on Android / desktop / iOS | No devices or push credentials | Yusuf: provide devices or testers per platform; iOS web push limitations stay documented regardless |
| 9 | TestSprite run against the change | The CLI rejects localhost and must not test an older production build | Release owner: provide a reachable staging URL that contains this commit |
| 10 | Live prayer-time / Overpass provider check | Outbound provider calls are not authorized here | Yusuf: authorize a live provider probe, or accept the local normalisation tests as the only evidence |
| 11 | Any populated server-rendered journey (session detail, recap) on this machine | `.env` in the worktree has `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` but **no `SUPABASE_SERVICE_ROLE_KEY`**, so `supabaseAdmin` throws and the route boundary replaces the page (proved 2026-10-30, see `us6-rendered-acceptance.md`) | Yusuf: add `SUPABASE_SERVICE_ROLE_KEY` to the worktree `.env` (or run against a deployed build that has it). The key is a secret — do not paste it into a report or commit it |

## Not blocked

- Source and local gates: 11 spec 027 suites (142 tests), 120 neighbouring suites (1,341 tests),
  TypeScript exit 0, production build exit 0. See `evidence/local-gates.md`.
- The marketplace export's refusal behaviour, the bench contract, the confirmation matrix, the
  recap story outcomes and the link shapes are all proven locally against real modules.
