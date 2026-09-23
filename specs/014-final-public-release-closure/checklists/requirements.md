# Requirements Checklist — Spec 014

This is the `/speckit.checklist` artifact: **unit tests for the requirements**, not for the code.
`/speckit.implement` reads this checkbox state as a gate and asks before proceeding when items
are unchecked.

**Two rules.**

1. An item is ticked only when the answer is verifiable from `spec.md`, `plan.md`,
   `reconciliation.md` or `research.md` — not from intention.
2. **CHK-R items are release gates, not spec-quality items. OpenCode may NOT tick them.** They
   are ticked by evidence, and several can only be ticked by the owner.

---

## A. Specification quality

- [x] CHK-A01 Every requirement states an observable outcome, not an implementation
- [x] CHK-A02 Every requirement is uniquely identified (FR-201..FR-245)
- [x] CHK-A03 No requirement duplicates one another spec already owns and proved
- [x] CHK-A04 Zero `[NEEDS CLARIFICATION]` markers remain
- [x] CHK-A05 Every founder decision is stated as locked, with the contradicted prior decision named
- [x] CHK-A06 Out-of-scope is explicit, not implied
- [x] CHK-A07 Every success criterion names the evidence class that can satisfy it
- [x] CHK-A08 No success criterion can be satisfied by a source read alone where runtime is meant
- [x] CHK-A09 Baseline SHA is named and every measured fact carries its class
- [x] CHK-A10 Facts that are **not** known are listed as not known, not omitted

## B. Scope discipline

- [x] CHK-B01 This spec evolves an existing application; no retroactive redesign is proposed
- [x] CHK-B02 Untouchable boundaries are enumerated in `plan.md` §3
- [x] CHK-B03 A do-not-create list exists so no second admin area / audit / publish path appears
- [x] CHK-B04 Landed seams are assessed keep-or-replace with reasons, not replaced by default
- [x] CHK-B05 The media skill is extended, never duplicated
- [x] CHK-B06 Launch blockers and enhancements occupy separate waves
- [x] CHK-B07 No production SQL, merge, publish, live-money or force-push is assigned to an agent

## C. Task-debt reconciliation

- [x] CHK-C01 Every enumerated unchecked item carries exactly one classification
- [x] CHK-C02 Every item records spec, task id, evidence, and why
- [x] CHK-C03 Every SUPERSEDED item names its successor
- [x] CHK-C04 No item is PROVEN_DONE on a prior agent's word alone
- [x] CHK-C05 Coverage is stated honestly, including what was **not** enumerated
- [x] CHK-C06 Deterministic rules exist so the residue can be classified without judgement
- [x] CHK-C07 A runnable census command is provided for the residue
- [ ] CHK-C08 The residue census has actually been run and diffed (**T-014-001**)

## D. Task quality

- [x] CHK-D01 Every real task carries all sixteen required fields
- [x] CHK-D02 Every task names exact files or modules
- [x] CHK-D03 Every task names its dependencies
- [x] CHK-D04 `tasks.md` has a SKILLS column bound to skills that actually exist in `.claude/skills/`
- [x] CHK-D05 Every task has at least one negative control
- [x] CHK-D06 Every task states its required evidence class and evidence path
- [x] CHK-D07 No task requires the implementer to invent architecture
- [x] CHK-D08 Tasks that cannot complete without a gate say so in Status, rather than pretending

## E. Founder decisions represented

- [x] CHK-E01 FD-1 flagship: Obsidian Energy locked; House Jersey stays archived; zero stock is not a blocker
- [x] CHK-E02 FD-2 media: all four images plus video; every listed behaviour has a requirement
- [x] CHK-E03 FD-2 research: Baymard and Shopify practice consulted before criteria were fixed
- [x] CHK-E04 FD-3 platform: all eleven combinations mapped against the landed resolver
- [x] CHK-E05 FD-4 digital: specified, sequenced P1, explicitly not blocking the physical launch
- [x] CHK-E06 FD-5 import: adapter list, normalized draft, provenance fields, seven NEVERs
- [x] CHK-E07 FD-6 support: chat-first; the `/contact` regression named as a defect, not a completion
- [x] CHK-E08 FD-6 fan-out: both directions specified, with redaction and dedupe
- [x] CHK-E09 FD-6 AI boundary: AI may never state payment/refund/order/delivery/membership state
- [x] CHK-E10 FD-7 admin: all 24 surfaces listed; field matrix precedes any build
- [x] CHK-E11 FD-8 HitPay: 21-case sandbox matrix precedes any live consideration
- [x] CHK-E12 Analytics: eleven events, purchase dedupe, refund references original transaction
- [x] CHK-E13 FCM/email: registration and enqueue explicitly separated from delivery
- [x] CHK-E14 Seven-tab audit present and explicitly not allowed to derail the Store launch

## F. Safety and honesty

- [x] CHK-F01 No requirement can be satisfied by fabricating stock, success, or provider state
- [x] CHK-F02 Secrets are referenced by name and never printed; salt is matched, never shown
- [x] CHK-F03 Sensitive content is excluded from push and email previews
- [x] CHK-F04 RLS and least privilege are preserved; no policy is widened
- [x] CHK-F05 Historic products and orders are never deleted, only archived
- [x] CHK-F06 Worship surfaces carry no advertising and no monetisation
- [x] CHK-F07 A negative control is required before any reported absence
- [x] CHK-F08 CDP measurement may never be reported as a Playwright pass
- [x] CHK-F09 `in-main` and `live` are distinct claims throughout

## G. Analyze readiness

- [x] CHK-G01 `analyze.md` exists with stable finding ids
- [x] CHK-G02 Every CRITICAL finding is resolved or has a named owning task
- [x] CHK-G03 Every FR maps to at least one task
- [x] CHK-G04 Every SC maps to at least one task
- [x] CHK-G05 No task exists without a parent requirement
- [x] CHK-G06 Terminology is consistent across spec, plan, tasks and reconciliation

---

## R. Release gates — NOT tickable by the implementer

These record reality. An unticked box here is a true statement about the product, not a
criticism of the implementer.

- [ ] CHK-R01 CI executes real steps (non-zero billable time, downloadable log archive) — **OG-201**
- [ ] CHK-R02 PR #9 proves 42/42 + typecheck 0 + build 0 at a named head SHA
- [ ] CHK-R03 PR #1 resolved — rebased or closed with a reason
- [ ] CHK-R04 Deployed `/version.json` equals merged main — **OG-204**
- [ ] CHK-R05 HitPay sandbox credentials present and webhook registered — **OG-202**
- [ ] CHK-R06 Sandbox acceptance matrix 21/21 green
- [ ] CHK-R07 One sandbox order reaches `paid` via a real provider webhook
- [ ] CHK-R08 Duplicate webhook and duplicate refund each apply exactly once
- [ ] CHK-R09 Restock proven exactly once
- [ ] CHK-R10 Reservation six-step lifecycle proven on a real order
- [ ] CHK-R11 All five flagship media reachable in the PDP gallery at six widths
- [ ] CHK-R12 Gallery CLS = 0 at all six widths
- [ ] CHK-R13 Zoom loads a genuinely higher-resolution asset, or honestly declares none exists
- [ ] CHK-R14 Store/PDP support CTA opens support chat for member and guest-through-sign-in
- [ ] CHK-R15 Support message produces inbox + badge + in-app + admin push + admin email + deep link
- [ ] CHK-R16 Admin order chain paid→packed→shipped→delivered walked with audit and notification
- [ ] CHK-R17 Every admin store surface carries a recorded verdict
- [ ] CHK-R18 A product can be created, previewed and published from the UI with no SQL
- [ ] CHK-R19 GA4 shows eleven events; purchase not double-counted across reload/device
- [ ] CHK-R20 One real device push received and deep link opens the right surface — **OG-208**
- [ ] CHK-R21 One transactional email confirmed delivered at the provider — **OG-207**
- [ ] CHK-R22 Seven-tab journey walk recorded at one deployed SHA
- [ ] CHK-R23 Trust sweep clean: no fake stock, fake success, dead buttons, raw backend errors
- [ ] CHK-R24 AntiGravity independent red-team pass on the deployed build

**Only when CHK-R01..CHK-R24 are ticked may `READY_FOR_HITPAY_PRODUCTION_CUTOVER` be stated,
and even then the cutover itself is OG-209 and remains the owner's action.**
