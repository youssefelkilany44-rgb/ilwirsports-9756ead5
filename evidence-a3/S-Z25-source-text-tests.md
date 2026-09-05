# S-Z25 — inventory of every test that reads source text

Date: 2026-09-05. Lane A3, branch `feat/a3-verify-2026-09-05` from `0df459f46`.

## Population: 275 test files contain `readFileSync` (of 641 total test files)

Target buckets (static extraction, `hermes-verify-sz25-v2.py`):

- `src/` direct path: 66 — pin strings/handlers in route, lib, component source.
- dynamic directory sweeps (`resolve(process.cwd(), …)` + `readdirSync`, ~62 sweep
  files; 198 dynamic-path total): all-routes-mounted, mcp-boundary-audit,
  contrast-wcag-aa, i18n-no-missing-keys, full-app-a11y-scan, etc.
- migration SQL: 17. Workflows: 2. Specs: 1. Config-flavoured (package.json,
  thresholds, tokens): remainder of the small bucket.
- 154 files flow file content into `expect()`. 53 files pin literals ≥50 chars
  (JSX line-wrap hazard class).

## The four last-round breakages, mapped to classes

1. String moved during decomposition (`admin-order-status-update`, "Mark Packed"):
   single-file grep measured layout, not behaviour. Fixed by searching the UNION
   of [label table, actions component, route] + pinning the `paid: { label }`
   table + keeping the behavioural half (`checkOrderTransition` import).
2. Handler inlined (`admin-orders-contact`, search box / cancel): regex pinned the
   exact `onChange={(e) => …}` shape. Survives only as call-site pins.
3. Guard stronger than the regex: regexes on implementation shape rot when the
   code improves. Fix is behavioural import, not a wider regex.
4. JSX wrapped "Goal Difference" (`season-qualification-copy`): fixed by
   collapsing whitespace before matching — the house pattern for all copy pins.

## The dangerous direction: dead code stays green

`cancelOrder` was defined with no call site and the string pin stayed green; only
the sibling call-site assertion (`toContain("onClick={() => cancelOrder(o)}")` in
`admin-orders-contact.test.ts:62`) caught it. Complementary pattern:
`order-transitions.test.ts:117` requires `cancelOrder`'s body to read the shared
graph (`checkOrderTransition`) rather than a hand-written list — a source-text
test that asserts coupling, not mere presence.

## Ranking (highest risk first)

1. **Presence-only string pins on user-visible copy or handler wiring, with no
   call-site or render coupling** — can sit in dead code forever green. THE class
   to move. Verdict: belong in render tests (import the component/route, assert
   the rendered output or the wired handler), keeping at most a call-site pin as
   the sibling.
2. **Long-literal pins (53 files, ≥50ch)** — one Prettier/JSX wrap away from red
   while the feature works. Verdict: keep in source-text form ONLY with the
   whitespace-collapse pattern (`season-qualification-copy`); otherwise move to
   render tests where wrapping is harmless.
3. **Regex pins on implementation shape** (mutation bodies, inline handlers) —
   break on renames/inlining/stronger guards. Verdict: replace with behavioural
   imports where a unit exists (`checkOrderTransition` model); keep the regex only
   when no importable unit exists, and pin the smallest stable token.
4. **Single-file pins for things that legitimately move** (labels, tables, roles)
   — union-search or table-pin pattern (`admin-order-status-update` model).
   Verdict: fine as source-text tests after the union/table treatment.
5. **Directory sweeps** (all-routes-mounted, mcp-boundary, contrast, i18n) —
   robust to moves by construction; their blind spot is dead code, which is
   covered by classes 1–4. Verdict: keep; no change.
6. **Migration / workflow / spec / config reads** — assert inventory/registration,
   not behaviour. Verdict: keep; outside this finding.

## Negative control status

- A grep returning zero was treated as suspect throughout: `cancelOrder` shows
  live call-site + graph-coupling assertions (not dead today); "Goal Difference"
  resolves to the whitespace-collapsed test (present, not missing).
- UNVERIFIED — per-file verdicts for all 275 (which of class 1–2 each file falls
  in) need the full pass; the ranking and the house patterns above are the
  instrument for it, not the completion of it.

```
DID: S-Z25 inventory (275 files bucketed) + ranking with render-test verdicts per class.
EVIDENCE: v2 classifier counts (66 src-direct, ~62 sweeps, 17 migration, 53 long-literal pins, 154 flowing into expect); read the four fixed tests + cancelOrder sibling (admin-orders-contact:62) + graph-coupling (order-transitions:117) + collapse pattern (season-qualification-copy:5-6).
FAILED: none.
BLOCKED: none.
NOT DONE: per-file class verdicts for all 275; moving class-1/2 tests to render tests (implementing-lane work, proposed not executed).
NEXT: S-Z30 denied-side 25; T011 paid-order totals; T031-T033 runbook; spec 007.
SKILLS TABLE: | Skill | Invoked how | What it changed |
| fable-verification | skill_view loaded; opened each cited test file and counted, not trusting the report | grounded the four breakage classes in file:line |
| testing-evidence-collector | skill_view loaded; demanded the dead-code direction, not just the red direction | surfaced cancelOrder as the ranking driver |
self-score 8/10
```
