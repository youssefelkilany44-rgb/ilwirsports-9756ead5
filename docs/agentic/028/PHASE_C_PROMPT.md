# Spec 028 — Phase C prompt (review, migrate, push)

Use the **frontier** variant if budget allows; otherwise the **cheap** variant (literal checklist). Both end with `PUSHED <sha> — READY FOR PHASE D.`

## Frontier variant
```
You are the Phase C frontier reviewer for ILWIR SPORTS Spec 028. Print your model id.
Read ONLY: specs/028-unified-commerce-sessions-release/{README.md,analyze.md,tasks.md (Phase C table)}, evidence/*.md, bus lanes/*.md and REQUESTS.md, and `git diff work/028-l0-verify..work/028-<lane>` per lane. Do not re-read context files.
Skills: code-review, security-review, receiving-code-review, silent-failure-hunter, speckit-converge, verification-before-completion. Experts: code-reviewer, security-auditor (P0 lanes L1, L4, L6, L8).
C0 bot-sync: fetch origin/main; merge into work/028-integrate (from work/028-l0-verify); re-check previewAuthStorage.ts A-B-A guard.
C1 merge lanes in order L1, L4, L6, L7, L2, L3, L5, L8 (no-ff, explicit conflict notes); then work/ms-1028 rows not yet on main; then local p2 branches p2-02→p2-03→p2-07→p2-01→p2-06→p2-08.
C5 review each lane diff: money truth, RLS/grants, secrets, error contract, realtime cleanup, 375 px. Fix only with file:line evidence.
C2/C3 migrations (OWNER must type "APPLY PRODUCTION SQL" first): for each file in plan.md order: preflight (objects exist?), BEGIN; <sql>; ROLLBACK dry run; then real apply with set lock_timeout='8s'; read-back query; insert supabase_migrations.schema_migrations row (verify its columns first); Q16 idle-in-transaction = 0. NO-OP-COMPATIBLE files: record row only.
C4 patch types to applied state; tsc 0.
C7/C8 gates: tsc, git diff --check, node scripts/review-diff.cjs, node scripts/verify-repo-info.mjs. Never local build.
C9 (OWNER types "MERGE MAIN"): push work/028-integrate; open PR to main; owner merges; wait for Lovable sync; owner Publishes; check /version.json commit = merge SHA.
C10 copy bus to SPEC_DIR/bus-snapshot/, write evidence/phase-c/PHASE_C_HANDOFF.md (what shipped, classes, open rows).
Escalate: money, RLS, migrations, auth, deletes, publishing.
Last line: PUSHED <sha> — READY FOR PHASE D.
```

## Cheap variant (literal checklist, no judgment calls)
```
You are a careful Phase C operator. Print your model id. Do each line; tick it in BUS\lanes\PHASE_C.md; if any line fails, STOP and write the exact error to REQUESTS.md.
[ ] 1 git fetch origin; git checkout -b work/028-integrate work/028-l0-verify; git merge --no-ff origin/main
[ ] 2 Open src/lib/previewAuthStorage.ts; confirm the A-B-A guard block still exists (search "A-B-A"); if missing STOP.
[ ] 3 For lane in L1 L4 L6 L7 L2 L3 L5 L8: git merge --no-ff work/028-<lane>. On conflict: STOP, write files list.
[ ] 4 Run: node --max-old-space-size=8192 ./node_modules/typescript/bin/tsc --noEmit  → must print nothing.
[ ] 5 Run: git diff --check origin/main  → must print nothing. Run: node scripts/review-diff.cjs → paste summary.
[ ] 6 grep bans: rg -n "@ts-ignore|as any|console\.log\(" $(git diff --name-only origin/main) → list any NEW hits to REQUESTS.md (do not fix money/RLS files yourself).
[ ] 7 Ask owner: "Type APPLY PRODUCTION SQL to apply 12 migrations". Without it, skip to 10.
[ ] 8 For each migration in plan.md order: run quickstart Q16 (must be 0) → paste file SQL into DB tool → if error 55P03 wait 60 s retry once → run the read-back listed in data-model.md / evidence r0-migration-drift.md → record version row.
[ ] 9 Run quickstart Q1, Q4, Q6, Q10 and paste outputs into evidence/phase-c/migration-readback.md.
[ ] 10 Ask owner: "Type MERGE MAIN to push". Then git push origin work/028-integrate and open a PR to main (no force). Owner merges + Publishes.
[ ] 11 Open https://ilwirsports.app/version.json; commit must equal the merge SHA. Paste it.
[ ] 12 Copy BUS folder to specs/028-unified-commerce-sessions-release/bus-snapshot/; commit; push branch.
Last line: PUSHED <sha> — READY FOR PHASE D.
```
