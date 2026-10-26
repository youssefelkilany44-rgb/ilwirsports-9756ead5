# LOVABLE KNOWLEDGE — what agents need to know without spending credits

Read this before touching Lovable. Companion to `docs/ai/GUARDRAILS.md` and AGENTS.md (Lovable-agent rules).
Network note: this worker could not browse the web (restricted network). Everything below comes from the repo, the
Lovable connector's own tool descriptions, and read-only connector calls made on 2026-10-26. Anything else is marked UNVERIFIED.

## Identifiers (verified via read-only `list_workspaces` and `list_projects`, 2026-10-26)
- Workspace: `5a0a333e821f6ae9347d` ("yusuf's Lovable", role owner, plan pro).
- Project: `ILWIRSPORTS.APP`, id `30f83fcd-12f5-4c50-9ee3-df47d5332543`, `is_published: true`, `publish_audience: public`,
  `last_edited_at 2026-10-26T16:08:09Z`.
- Other workspaces on the account (`ilwir's Lovable`, `jo's Lovable`, `ws01`, `ws02`, …) hold other projects, including
  "ILWIR Elevate" and "Project Spark". Do not confuse them with ILWIRSPORTS.APP.

## Credits and the gate (what is allowed without the owner)

| Connector tool | What it does (per its own description) | Credits | Rule |
|---|---|---|---|
| `list_workspaces`, `list_projects`, `get_project`, `list_messages`, `list_edits`, `list_files`, `read_file`, `get_diff` | Lookups (list or get). They change nothing in the project. | The connector instructions name only `send_message` and `create_project` as credit-consuming. Billing of lookups: UNVERIFIED | Use freely. Prefer small `limit` values (see below). |
| `deploy_project` | "Deploy (publish) a project to production hosting on lovable.app" | Not stated | Treat as a publish. Do NOT call without the owner's explicit OK in the current request. Whether it is identical to clicking Publish in the Lovable UI: UNVERIFIED |
| `send_message`, `create_project` (with initial message) | Send work from the MCP client's AI agent to Lovable's AI agent | **Consumes workspace credits** | Forbidden without the owner's explicit OK for that exact action (AGENTS.md). "Fix and push", "continue" or "tell all agents" is NOT authorization. |
| `respond_to_approval` | Answers an `awaiting_input` pause | Not stated | Only when the owner asks. If `requires_secure_form` is true, give the owner `editor_url`; never ask for or accept a credential in chat. |

- The owner clicking **Publish** in Lovable is the real gate for published state. Verify the live site afterwards
  (`/version.json` shows the pushed SHA; `scripts/live-smoke.mjs`), not Lovable's status alone (AGENTS.md rule 6).
- Never message the Lovable agent to "fix the build" yourself. The owner does that from the Lovable UI.

## Reading large results safely
- `list_messages` returned 237,457 characters for 10 messages on 2026-10-26. The connector saved the full result to a
  file. Use `jq` on that file, for example `jq -r '.messages[] | "\(.created_at) | \(.role) | \(.status) | " + (.content | gsub("\n";" ") | .[0:160])'`,
  instead of reading it whole.
- Message fields: `content`, `created_at`, `edit_id`, `message_id`, `role`, `status`.

## Build failures: how to read them
- Lovable shows a build failure as a **user** message, for example (2026-10-26T15:44:23Z):
  "The latest build failed, so publishing is blocked. Fix the build errors so the project builds again."
  The bot answers with `lov-think` "Check build errors log first." (2026-10-26T15:50:50Z). Earlier: 2026-10-24T07:09:09Z and 07:19:15Z.
- "Try to fix: <summary>" (2026-10-24T23:43:16Z) is an owner-triggered bot fix for a specific bug.
- The build log text itself was NOT retrieved by this worker. There is no connector tool confirmed for reading it. UNVERIFIED.
- To reproduce a build failure in a cloud session: `node scripts/build-gate.cjs --run` (memory-gated, cloud only). It
  prints the scanner's findings for the two browser-externalization lines. The PC does not build (owner rule).
- Lovable installs with `bun install --frozen-lockfile`. Any new package must be added with `bun add` and `bun.lock` committed,
  or Lovable's build fails even when local tests pass (incident 2026-10-07; see `scripts/review-diff.cjs`).

## The bot commits straight to `main`
- Author `gpt-engineer-app[bot]`. Commit messages seen: "Changes", "Work in progress", "Fixed RLS…", "Refreshed Supabase keys".
- Count in this repo's history on 2026-10-26: 322 commits authored by the bot (`git log --author=gpt-engineer-app`).
- It has removed the preview-auth A-B-A guard in `src/integrations/supabase/previewAuthStorage.ts` repeatedly. The file has
  31 commits in history; the owner counts 8 removals. Restore procedure: `docs/ai/GUARDRAILS.md`, "After a Lovable bot merge".
- It also writes SQL to `drizzle/migrations/*.sql`. Mirror each new file (DRIZZLE MIRROR LAW). Never delete the drizzle files.

## What is not known (UNVERIFIED)
- Whether `deploy_project` is the same as the UI Publish button, and what it does to the bot's pending commits.
- Whether read-only connector calls consume credits.
- The exact contents of Lovable's build log (the reason a given build failed).
- Whether the Lovable workspace's build used the same Node memory setting as the repo (`package.json` build script uses
  `--max-old-space-size=8192`; `scripts/build-gate.cjs` uses 8000).
