# Agent 4 contrast-gate negative control

Date: 2026-09-04  
Gate: `src/test/contrast-wcag-aa.test.ts`  
Worktree: `D:\app\ilwirsports2\_codex_work\ilwir-a4-experience-lane`

1. Baseline run passed: `5 tests passed`, exit code `0`.
2. Temporary source probe `src/verification-low-alpha-probe.ts` contained only `text-mist/60`.
3. The same gate failed: `Found 1 sub-4.5:1 contrast violations: src\\verification-low-alpha-probe.ts:1 -> text-mist/60`, with `1 failed, 4 passed`, exit code `1`.
4. The probe was removed immediately.
5. Recovery run passed as part of the focused suite: `4 files passed, 25 tests passed`, exit code `0`.

This proves the gate detects the targeted low-alpha regression. It does not claim full WCAG coverage or replace runtime computed-contrast measurements.
