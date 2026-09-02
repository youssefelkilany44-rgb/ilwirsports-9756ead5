# Plan: 006 — Store & Commerce Operations

**Base SHA:** `120fc6ae0` · **Deployed (behaviourally confirmed):** `ac959bf88` + `654d50d2f` present
**Stack:** TanStack Start + React 19 SSR · Supabase Postgres with RLS · Vite 7 · vitest · TestSprite CLI

This plan says *how* the §5 matrix gets filled in. It adds no product features. Every task in
`tasks.md` resolves to one of the five method sections below.

---

## 1. Why the method is measurement-first

The three incidents in `spec.md` §1 share one shape: **the artefact existed and the behaviour did
not.** A handler compiled but no route was generated. A JSON file was written but was unparseable.
A test suite asserted a DOM state that was actually present. In each case the source-level signal
was green and the runtime signal was the opposite.

So the ordering below is fixed and is not negotiable per task:

```
  read the code  ->  probe the deployed runtime  ->  run a negative control  ->  only then conclude
```

A control is mandatory because two of this session's five investigations produced a **wrong
negative** that a control caught within a minute: sitemaps "serving text/html" (an artefact of
`curl -I`; GET is correct), and a bundle "404ing" (the nonsense-path control returned 404 while the
real bundle returned 200). Report no defect without its control.

## 2. Evidence storage

```
specs/006-store-commerce-operations/evidence/
  guest-checkout.md        S-C01, S-C02
  member-checkout.md       S-C03
  admin-orders.md          S-A01..S-A06
  mcp-tools.md             S-M01..S-M05
  README.md                index: task -> file -> date -> SHA probed
```

Each entry records: task id, deployed fingerprint at the time, the exact probe, the raw result, the
control and its result, and the resulting status word from `spec.md` §3. Screenshots may accompany
a DOM measurement; they may never replace one.

## 3. Method per class of task

### 3.1 Database-effect proof (S-C02, S-A02..S-A06)

Read the before-value, perform the action in the UI as the stated role, read the after-value, then
reload the page and read the rendered value. Three reads, not one. For `S-C02` the columns are named
explicitly in `spec.md` §4.1 — record each one; do not summarise as "reservation worked".

Idempotency steps (`S-C02d`, `S-C02f`, `S-M04`) require the action **twice** and assert the second
is a no-op. That is the only way these bugs surface.

### 3.2 Route-existence proof (S-M01, and any new endpoint)

`createFileRoute` present in the source is necessary and **not** sufficient — the season-close hook
proved that a file can look correct and generate no route. Confirm the entry exists in
`src/routeTree.gen.ts`, then probe the deployed URL and compare against a sibling control that is
known to be mounted. `src/test/api-hook-routes-registered.test.ts` now guards the hooks directory;
S-M01 needs the equivalent for the MCP registry.

### 3.3 Authorization proof (S-A06, S-M02, S-M05)

An RLS assertion is proven only from the *other* side: sign in as the role that must be denied and
confirm denial. A staff-side success proves nothing about a customer's access. Map the Postgres
error codes rather than guessing: `42703` column missing, `42P01` relation missing, `22P02` failed
cast, `42501` RLS or grant denial.

### 3.4 Payment proof (S-C01, S-C03, S-X02)

**HitPay sandbox only.** No live keys, no real charge, no secret in any output. Drive to the sandbox
handoff and assert the order row, the reservation columns and the audit rows. A real paid order is
owner-gated and out of scope for every task here.

### 3.5 Third-party test results (S-X04)

TestSprite output is an input, not a verdict. Of six failures on 2026-09-02, two were disproven in
under a minute and one was a stale test expectation rather than a defect. Classify every result as
**reproduced** or **false positive** with the evidence, and report the two separately.

## 4. Sequencing

| Wave | Contents | Gate to the next wave |
|---|---|---|
| **W0** | S-A01 (Mark Packed root cause), S-X01 (deploy fingerprint), S-C12 and S-C13 (both implemented at HEAD), S-X05 (QA fixtures), S-X06 (route mount guard) | S-A01 has a captured server error — not necessarily a fix yet; fixtures exist so the runtime proofs below can run |
| **W1** | Agent 1: S-C12r, S-C13r, S-C01, S-C02, S-C03 · Agent 2: S-A02, S-A03, S-M01, S-M02, S-M03 | The customer money path and the MCP write boundary are both characterised |
| **W2** | Agent 1: S-C04, S-C05, S-C06, S-C07, S-C08, S-C11 · Agent 2: S-A04, S-A05, S-A06, S-A07, S-A08, S-M04, S-M05 | Every P0/P1 matrix row has a status word that is not `unverified` |
| **W3** | S-C09, S-C10, S-A09, S-A10, S-X02, S-X03 | — |
| **W3b** | S-C11f, S-C11g, S-M02a, S-X07 (convergence round 2) | Both lanes' residual findings closed |
| **W4** | S-X04 selective TestSprite, then converge | Only journeys a human already walked |

W0 is not parallel: S-A01 blocks the whole admin fulfilment lane, and its root cause may change
what W1's admin tasks need to prove.

## 5. Agent mechanics

Separate worktrees off `main`:

```
git worktree add ../ilwir-006-customer -b feat/006-store-customer
git worktree add ../ilwir-006-admin    -b feat/006-store-admin
```

- File ownership is the table at the top of `tasks.md`. The three shared files
  (`store-pricing.ts`, `orders.functions.ts`, `cart.functions.ts`) default to Agent 2; Agent 1
  raises a request rather than editing.
- No `git add -A`. Stage named paths only.
- No direct pushes to `main`. The coordinator merges after verifying the diff and running gates.
- Gates before any handoff: `npx vitest run --project unit` (not bare `npx vitest run`, which the
  storybook workspace hijacks), `./node_modules/.bin/tsc --noEmit --pretty false`, `npm run build`.

## 6. Risks

| Risk | Mitigation |
|---|---|
| An agent ticks a box from a green test | §3 forbids concluding without a runtime probe and control; the ledger requires pasted evidence |
| An agent reopens settled work | The PHASE-A "what is NOT wrong" list is restated in `tasks.md`; reopen only with proof |
| A defect is reported that is a measurement artefact | Control mandatory; two occurred already this session |
| Deploy state is misread | `/version.json` may say `unknown`; use the S-X01 fingerprints |
| Credentials creep into scope | HitPay stays sandbox; no agent enters a password; owner-gated items stay listed, never performed |

## 7. Out of scope for this plan

Applying the season-close cron migration (blocked on pg_cron, pg_net and the vault secret);
anything on the PHASE-A "what is NOT wrong" list; live payment; the marketplace backlog in
`spec.md` §7.
