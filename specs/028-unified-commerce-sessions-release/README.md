# Spec 028 — Unified Commerce, Sessions & Release Convergence

| Field | Value |
|---|---|
| Status | Phase 0 DONE · Phase A DONE (analyze: 0 CRITICAL / 0 HIGH) · **Phase B READY** |
| Created | 2026-10-31 (Asia/Kuala_Lumpur) by the frontier planner (Notion AI chat) |
| Baseline | `main` = Lovable `latest_commit_sha` = live `/version.json` = `9a387626e0cecc3aaf64097164b745bd8097e255` (build_source `git`) |
| Local WIP (UNPUSHED) | `w-ms-1028` HEAD `a197987527fe8a770326b4190ed849e67c3a81ae` + 45 dirty paths (multi-rail engine). Unverifiable from the cloud → task T001 (R0) verifies it on the PC first. |
| Remote work branch | `work/ms-1028` = `08fb7f5a07d724a938228f8817e1a245697ec041` (Spec 026 batch 3) |
| Live DB head | `20261031000000_multirail_payment_orchestration`; 9 older migrations unapplied (see PIP §Ground truth) |
| Supersedes | Unified Multi-Rail plan Part A+B, "store and payments and sessions" prompts, Spec 026/027 open rows, Phase C C0–C10 |

## Files

| File | Purpose |
|---|---|
| `phase-0/OWNER_INPUT.md` | Owner words, verbatim, with sources. Nothing here may be dropped. |
| `phase-0/PRD.md` | Personas, journeys, tier acceptance matrix, success metrics, non-goals |
| `phase-0/PIP.md` | Ground truth (VERIFIED/ASSUMED/UNKNOWN), workstreams, risks, owner gates, decisions D1–D7 |
| `spec.md` | FR-028-001…092, NFRs, success criteria, evidence classes |
| `research.md` | Technical decisions R1–R12 with rejected alternatives |
| `plan.md` | Architecture, reuse-first file map, lanes, migration order, gates |
| `data-model.md` | Live-verified schema + exact SQL for 3 new migrations (M1–M3) |
| `contracts/contracts.md` | Server functions, RPCs, realtime channels, MCP tool schemas, error contract |
| `checklists/requirements.md` | Spec quality checklist (all PASS) |
| `tasks.md` | Executable tasks for a cheaper implementer (lanes L0–L8 + LZ) + Phase C rows C0–C10 |
| `analyze.md` | Consistency analysis + FR→Task traceability |
| `quickstart.md` | Runtime-proof recipes: SQL read-backs, click paths, MCP calls |
| `../../docs/agentic/028/*` | Doctrine, luxury design system, skills/experts routing, worker prompt, Phase B/C/D prompts |

## Start here (owner)

1. Skim `phase-0/PIP.md` §Decisions. Defaults apply unless you change them.
2. Open `docs/agentic/028/PHASE_B_START.md` and follow it step by step on the PC.
3. Phase B → `BUILD CONVERGED — READY FOR REVIEW` → `PHASE_C_PROMPT.md` → `PUSHED <sha> — READY FOR PHASE D.` → `PHASE_D_PROMPT.md` → `GO` / `NO-GO`.

## Evidence classes (strict ladder)

`SOURCE` < `LOCAL_TEST` (tsc / static scripts) < `REAL_DB` (read-back from live DB) < `DEPLOYED_BROWSER` (live URL, real click path) < `EMULATOR` (Android Studio / desktop browser push) < `PROVIDER` (HitPay / Meta / FCM console confirms) < `REAL_DEVICE`.
Rule: **never convert CODE_READY into VERIFIED without runtime evidence.** A row's status names its highest proven class.

## Owner-only gates (no agent may do these)

Production SQL apply · main merge/push to main · Lovable Publish · HitPay live mode / real money · force push · owner-only secrets (HitPay live keys, Meta WhatsApp token, Mapbox token, FCM server creds) · deleting data · messaging the Lovable bot.
