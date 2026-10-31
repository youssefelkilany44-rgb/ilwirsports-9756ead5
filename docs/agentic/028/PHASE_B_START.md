# Spec 028 — Phase B start (gentle PC workflow for the owner)

## Step 1 — Get the files (pick one)
```powershell
cd D:\app\ilwirsports2\_codex_work\workspace-move-recovery\w-ms-1028
git fetch origin speckit/028-unified-commerce-sessions-release
git checkout origin/speckit/028-unified-commerce-sessions-release -- specs/028-unified-commerce-sessions-release docs/agentic/028
```
Or unzip `spec028-bundle.zip` into the repo root (folders `specs/` and `docs/` merge in place). This does not touch your 45 dirty files.

## Step 2 — Create the bus (outside the repo)
```powershell
$BUS='D:\app\ilwirsports2\.agentic\ilwir\028'
New-Item -ItemType Directory -Force "$BUS\lanes" | Out-Null
"# STATE`nphase: B`nbaseline: 9a387626`nlanes: L0 pending, L1-L8 blocked-by-L0, LZ last" | Set-Content "$BUS\STATE.md"
'# JOURNAL' | Set-Content "$BUS\JOURNAL.md"
'# REQUESTS (ESCALATE here)' | Set-Content "$BUS\REQUESTS.md"
'L0','L1','L2','L3','L4','L5','L6','L7','L8','LZ' | % { "# $_`nstatus: pending" | Set-Content "$BUS\lanes\$_.md" }
```

## Step 3 — Run L0 alone (one agent, best model you can afford)
Paste into the agent:
```
Read docs/agentic/028/WORKER_PROMPT_028.md and follow it. LANE=L0. Execute T001–T006 in order in this worktree (w-ms-1028). Do not push.
```
Wait for `LANE L0 DONE`.

## Step 4 — Create lane worktrees from the L0 branch
```powershell
cd D:\app\ilwirsports2\_codex_work\workspace-move-recovery\w-ms-1028
'l1-pay','l2-adminpay','l3-store','l4-ops','l5-mcp','l6-sessions','l7-market','l8-comms','lz' | % {
  git worktree add "..\w-028-$_" -b "work/028-$_" work/028-l0-verify }
```
Copy `node_modules` is not needed for tsc if you use a junction: `cmd /c mklink /J ..\w-028-l1-pay\node_modules node_modules` (repeat per lane).

## Step 5 — Launch lanes (up to 4 agents at a time)
Wave 1: L1, L6, L7, L4. Wave 2 (after L1 DONE): L2, L3, L5. Wave 3: L8. Last: LZ.
Prompt per agent (change LANE and folder):
```
Read docs/agentic/028/WORKER_PROMPT_028.md and follow it exactly. LANE=L1. Worktree ..\w-028-l1-pay, branch work/028-l1-pay. Run skill auto-discovery first, print your model id, heartbeat the bus, then execute your lane tasks in tasks.md in order. Do not push. When near usage limit print the NEAR USAGE LIMIT line.
```

## Step 6 — When an agent stops
- `NEAR USAGE LIMIT …` → open a new agent, paste the same prompt + "continue <T###> from <NEXT>".
- `ESCALATE` in REQUESTS.md → answer it in one line under the request, then tell the agent "resume".
- Two agents on one lane → stop the newer one.

## Step 7 — Finish
LZ prints `BUILD CONVERGED — READY FOR REVIEW` → open `PHASE_C_PROMPT.md`.

## Never (owner reminder)
No local builds, no pushes in Phase B, no production SQL, no Publish, no HitPay live, no messaging the Lovable bot. Reconnect the ILWIR Sports MCP connector in Notion/Claude before Phase D.
