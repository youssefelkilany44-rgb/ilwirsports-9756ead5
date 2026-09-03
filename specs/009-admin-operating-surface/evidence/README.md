# Evidence README — spec 009 admin operating surface

How evidence in this directory may be produced, attributed, and reused.
Enforced by T032; violations are audit findings, not style nits.

## The one rule (T032 — de-duplicated lane evidence)

**Every evidence file in this directory must be attributable to exactly one
measurement made by exactly one lane, and must say which.**

Concretely:

1. **One file, one owner.** Each evidence file carries a provenance header:
   the lane that measured it, the date, the target (URL + measured build SHA
   from `/version.json`), and the harness (Playwright/CLI/manual).
2. **Citation, not duplication.** A lane that did not run the measurement
   must link to the owning lane's evidence and say so
   ("per A3's seven-tab-sweep.md, run <id>") — never copy the file. Two lanes
   citing one measurement is fine; two lanes *presenting* one measurement is
   the failure mode T032 exists to kill.
3. **Byte-identical files across lanes are a defect by definition.** If the
   same file genuinely is one lane's evidence, the other lane cites it. If
   two lanes ran their own measurements, the files differ. There is no third
   case. (Found 2026-09-03: `evidence/mobile-rtl-a11y-375px.md` was
   byte-identical across the A1 and A2 worktrees.)
4. **Runtime or labelled.** A `proven`/`PASS` verdict requires evidence that
   reached the deployed code under test (a real request, a real browser DOM
   read, a real API response). A unit test, a `readFileSync` source contract,
   a jsdom render, or a mock is **local-head evidence** and must be labelled
   `local-head` in the verdict column — never `proven`.
5. **SHA or UNKNOWN.** Every runtime row names the build SHA it measured
   (`/version.json`), or writes `SHA: UNKNOWN`. A SHA copied from a task
   brief is a guess, and guesses are forbidden (spec header rule).
6. **Cross-lane contradictions are resolved by re-measurement,** not by
   picking the more confident document. Where two lanes measured the same
   surface and disagree (e.g. "1 H1" vs measured h1=2 on `/store`), the
   finding stays open until someone re-measures and records the harness.

## File naming

- `evidence/<topic>.md` — prose evidence with provenance header.
- `evidence/<topic>.plan.json` — a prepared TestSprite/CLI fixture not yet
  dispatched (state why in the file; a prepared fixture is not a run).
- Raw machine output goes in the lane's own `evidence-a3/raw/` (this lane)
  or an equivalent committed directory, referenced by relative path.

## Current provenance map

| File | Producer lane | Measured target | Type |
|---|---|---|---|
| `w0-admin-auth-blocker.md` | A2 (via A3 audit) | local dev 127.0.0.1:5173 (not deployed) | runtime, BLOCKED |
| `claims-audit.md` + addendum | A3 | read-only audit of A1/A2 worktrees + production | audit |
| `seven-tab-sweep.md`, `seven-tab-console-network.md` | A3 (2nd pass) | https://ilwirsports.app @ measured ca24b534b | runtime |
| `visual-a11y-pass.md` | A3 (2nd pass) | same | runtime, unblocked |
| `contrast-gate.md` | A3 (1st pass) | local vitest (negative control) | local-head, correctly labelled |
| `testsprite.md` | A3 (1st pass) | 1 run @ 2a84ec89c (SHA-mismatched) | runtime, qualified |
| `testsprite-fixture-obsidian-energy.plan.json` | A3 (2nd pass) | prepared fixture, NOT dispatched | prepared |
