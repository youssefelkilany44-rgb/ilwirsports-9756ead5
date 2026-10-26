---
name: spec-022-agentic-workflow
description: ILWIR active plan is spec 022; PHASE_STATE.md + lanes/*.md are the shared state every phase reads first; orchestrator prompt decides next step
metadata:
  node_type: memory
  type: project
  originSessionId: df0c73ec-2592-4c30-8416-5b791d7003e3
  modified: 2026-10-23T16:10:10.096Z
---

Since 2026-10-22, ILWIR work runs through `specs/022-launch-exit-control-and-growth/` in the phase-c-0929 checkout.
Main = 5c9009117 at push.

- `PHASE_STATE.md` is the shared state: phase, SHAs, lanes, migrations, Phase D %, blockers, NEXT.
- Each Phase B lane writes only its own `lanes/<lane>.md`.
- `ORCHESTRATOR_PROMPT.md` decides what to run.
- The contract is `docs/agentic/PHASE_WORKFLOW.md`, with a copy in brain `00_Brain/templates/`.

**Update 2026-10-24 (template v2):** coordination now lives on a shared bus at
`D:\app\ilwirsports2\_codex_work\.agentic\ilwir\022\`: STATE.md, lanes/*.md with claim + heartbeat, REQUESTS.md,
JOURNAL.md and UNIVERSAL_PROMPT.md. It sits outside git and every worktree (ignored by the outer repo's
`_codex_work/` rule). Lane files on lane branches were stale and caused duplicate work on lanes S and UX.

- The template lives at `D:\yusuf\mh islam\PROMPT_TEMPLATE_PHASE_ABCD_SPECKIT_1.1.md`, with copies in the repo at
  `docs/agentic/PROMPT_TEMPLATE.md` and in brain `templates/`.
- Converge moved to Phase C. Phase B runs one focused test per task and no builds.

**Why:** the owner wants A→B→C→D to run like an agentic workflow, where every phase knows the others and there is
never a "what next?".

**How to apply:**
- Start any ILWIR session by reading `PHASE_STATE.md`.
- Phase C applies migrations through the Lovable connector `query_database` (role postgres) only after the owner
  says "apply migrations".
- The HitPay live flip happens only through `HITPAY_FLIP_PROMPT.md`, after Phase D = 100%.

Related: [[test-accounts-no-passwords]], [[payment-guard-owner-decision]].
