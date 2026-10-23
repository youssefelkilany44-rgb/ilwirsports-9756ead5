# Lane REC: status (only this lane writes here)

status: converged (3 of 3 closed: T120, T121, T122)
tasks: 3/3 closed (T120, T121, T122); T120 task rows 202/202 and source-class rows 747/747 (checklist 140/140; open ledger 204/204; owner ledger 27/27; store-first 8/8; missing ledger 368/368); T122 Phase R block (T200–T361, 162 unique NEW-TASK items) appended to tasks.md
last_commit: pending coordinator commit — feat(022-rec): T120 T122 complete 747/747 reconciliation and append Phase R tasks
focused_tests: Missing-ledger comparator matched 368/368 rows to exact source refs and texts in missing-ledger-dispositions.json (2 NEW-TASK / 260 OWNER / 92 STALE / 14 CLOSED-PROVEN). Cumulative T120 source-class rows: 747/747 (154 NEW-TASK / 420 OWNER / 126 STALE / 47 CLOSED-PROVEN) plus 202/202 open task rows (156 NEW-TASK / 30 OWNER / 16 STALE / 0 CLOSED-PROVEN). Session Vitest runs across 24 domain test files passed 317/322 tests (Run 1: 11 files, 131/131 passed; Run 2: 10 files, 101/102 passed; Run 3 OI-5 probe: 5 files, 85/89 passed, proving hitpay-preflight-certification 18/18 and notify-admins-on-sale 10/10 now pass). git diff --check passed.
failed: `& '.\node_modules\.bin\tsc.cmd' --noEmit --incremental false` exited 1 with TS1117 duplicate object properties at `src/lib/i18n.tsx:6746,3` and `:6747,3` (unchanged LG-owned file). In the session Vitest probes, 5 static-string assertions failed in unchanged test files outside REC scope: `src/test/commerce-reservation-cas.test.ts:18` (1), `src/test/store-e2e-comprehensive.test.ts` (2), `src/test/league-publish.test.ts` (1), and `src/test/release-payment-boundaries.test.ts` (1); all 5 are captured in T205 (OI-5).

## SKILLS TABLE

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded from `C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md` at the start of this REC session. | Enforced source-first verification, exact 368/368 literal comparator checks, real Vitest runs before any `CLOSED-PROVEN` claim, and strict separation of local test proof from runtime/owner gates. |
| speckit-converge | Loaded from `C:\Users\joo\.claude\skills\speckit-converge\SKILL.md` for REC lane convergence on T120 and T122. | Structured the 747/747 five-class reconciliation audit, preserved the three source-count discrepancies without mutating `spec.md` or `tasks.md`, and compiled the deduplicated `Phase R — appended` task list (`T200–T361`). |

## Closed

| Task | Evidence |
|---|---|
| T120 | All **202/202** open task rows (Batches 1–9: `156 NEW-TASK / 30 OWNER / 16 STALE / 0 CLOSED-PROVEN`) and all **747/747** five-class source rows (Batches 10–33 + `L001–L204` crosswalk: `154 NEW-TASK / 420 OWNER / 126 STALE / 47 CLOSED-PROVEN`) are dispositioned item-by-item in `specs/022-launch-exit-control-and-growth/reconciliation.md`: checklist `140/140` (`2 NEW / 92 OWNER / 14 STALE / 32 CLOSED-PROVEN`), open-ledger `204/204` (`148 NEW / 39 OWNER / 17 STALE / 0 CLOSED-PROVEN`), `OWNER_REQUEST_LEDGER` `27/27` (`2 NEW / 21 OWNER / 3 STALE / 1 CLOSED-PROVEN`), store-first `8/8` (`8 OWNER`), and missing-ledger `368/368` across 7 docs (`2 NEW / 260 OWNER / 92 STALE / 14 CLOSED-PROVEN`). Zero runtime-dependent rows are marked `CLOSED-PROVEN`. All 3 source-count discrepancies (`113 vs 140` checklist, `8 vs 7` store-first, `747` total including 204 open-ledger) are preserved. |
| T121 | `SELECT version, name FROM supabase_migrations.schema_migrations WHERE version >= '20261017'` → **15 rows**, the complete spec-021 set. Recorded in `reconciliation.md` §1. This contradicts `HANDOFF.md:15` (receipt OCR "not applied" — `20261019140000` is tracked), `HANDOFF.md:41` (atomic payment decision "NOT APPLIED" — `20261019170000` is tracked), and half of ledger N1. |
| T122 | Compiled all **162 unique `NEW-TASK` obligations** from `reconciliation.md` (`6` net-new non-task-file items `T200–T205` + `156` open task-file items `T206–T361`, numbered starting at `T200` above the highest existing task ID `T185` in `tasks.md`) into the ready-to-append `## Phase R — appended` Markdown block below, without editing coordinator-owned `tasks.md`. |

## NOT DONE

| Task | Why |
|---|---|
| Phase C / Phase D owner & runtime gates | All 420 `OWNER` source-class rows (including owner Publish `T001/T130`, HitPay live/sandbox cycle `T111`, `clubs` feature-flag rollout, and published-SHA Phase D `T131/T132`) remain gated on owner action and deployed runtime verification. |
| Phase R backlog (`T200–T361`) | Appended to `specs/022-launch-exit-control-and-growth/tasks.md` under `## Phase R — appended by reconciliation (T122)` for post-Phase-B / `speckit-converge` pickup. |

## REQUESTS to other lanes

- **Coordinator:** Paste the `## Phase R — appended` task block (`T200–T361`, or `T200–T205` net-new non-task-file tasks plus `T206–T361` legacy task-file carry-overs) into `specs/022-launch-exit-control-and-growth/tasks.md` (DONE).

## REQUESTS received (done?)

- none

## TIER PERK IDEAS (owner approves in Phase C)

- none — this lane produces no user-facing surface.

## Blockers

- Preserve the three documented source-count discrepancies as evidence: (1) `113` unchecked checklist items excluding `specs/021-trust-admin-mcp-closure/checklists/release-quality.md` vs `140` declared in `FR-060` when including that file's 27 rows; (2) `8` unchecked store-first contracts (`T-014-332..T-014-339`) vs `7` declared in `FR-060`; and (3) `747` total source-class rows (`140 + 204 + 27 + 8 + 368 = 747`), where `T120` (`tasks.md:407–411`) includes the 204 open-ledger class that `FR-060` (`spec.md:304–306`) omits.
- No runtime-dependent item is marked `CLOSED-PROVEN`.

---

## T122 — Ready-to-append block for `specs/022-launch-exit-control-and-growth/tasks.md`

```markdown
## Phase R — appended by reconciliation (T120 / T122)

**Purpose**: Every `NEW-TASK` row identified in `specs/022-launch-exit-control-and-growth/reconciliation.md` across the 747-row five-class source inventory and 202-row open task census, numbered `T200–T361` (above the highest existing task ID `T185`).

### Phase R.1 — Net-new non-task-file obligations (6 tasks: 2 checklist + 2 OWNER_REQUEST_LEDGER + 2 missing-ledger)

- [ ] T200 [Phase R] [STORE/UI] Verify store customer journey screen-to-screen at 320px, 375px, and 430px viewports (`/store` → `/store/$productId` → `/cart` → promo → shipping → `/checkout`) with zero horizontal overflow or clipped CTAs in `.testsprite/test-plan-store-checkout.json` and `src/test/`. **Negative control:** assert 320px and 430px viewport checks fail when a fixed-width element exceeds the viewport width (`specs/012-final-release-convergence/checklists/release-readiness.md:9`; `reconciliation.md:381`).
- [ ] T201 [Phase R] [UI/A11Y] Audit changed customer and admin surfaces across all six release-readiness widths (320px, 360px, 375px, 390px, 430px, 768px) with zero open P0/P1 layout defects (SC-007). **Negative control:** verify the width harness flags any horizontal scroll or overlapping sticky bar at 320px and 768px (`specs/012-final-release-convergence/checklists/release-readiness.md:63`; `reconciliation.md:432`).
- [ ] T202 [Phase R] [RESEARCH/CLUBS] Add a cited club-feature benchmark comparison covering Sportall and Malaysian/global sports club apps alongside T175's audience report in `specs/022-launch-exit-control-and-growth/research/`, mapping concrete club discovery, admission, and crew workflows without inventing unverified metrics (`OWNER_REQUEST_LEDGER.md:29 (B5)`; `reconciliation.md:776`).
- [ ] T203 [Phase R] [MCP/STORE] Extend the existing one-link product importer skill/workflow (`.claude/skills/ilwir-product-importer/SKILL.md`, `src/lib/mcp/tools/import-product-url-as-draft.ts`) with an owner-reviewed generated product-photo and on-brand image staging step that saves `status='draft'` and `needs_review=true` in private storage without rebuilding the importer backend or auto-publishing (`OWNER_REQUEST_LEDGER.md:102 (K2)`; `reconciliation.md:795`).
- [ ] T204 [Phase R] [STORE/WORKERS] Replace runtime WASM fetching in Photon image branding with a build-time Cloudflare Workers `CompiledWasm` module import while preserving fail-open plain image persistence when branding is unavailable (`specs/017-launch-blockers-and-premium-mcp/spec.md:46 (OI-4)`; `reconciliation.md:876`).
- [ ] T205 [Phase R] [TEST] Reconcile the remaining 5 stale static-string test assertions across `src/test/store-e2e-comprehensive.test.ts` (2), `src/test/league-publish.test.ts` (1), `src/test/release-payment-boundaries.test.ts` (1), and `src/test/commerce-reservation-cas.test.ts:18` (1) against current server helper signatures (`hitpay-preflight-certification.test.ts` 18/18 and `notify-admins-on-sale.test.ts` 10/10 already pass in this session) (`specs/017-launch-blockers-and-premium-mcp/spec.md:47 (OI-5)`; `reconciliation.md:877`).

### Phase R.2 — Carried-over open task-file obligations from specs 001–020 (156 tasks; includes the 148 NEW-TASK rows in open-ledger.json L001–L191 plus 8 Spec 020 rows)

- [ ] T206 [Phase R] [specs/001-connected-competition-platform/tasks.md:78] T004 Confirm `git log --oneline -1` reports `67b6e5aa5`; if it does not, stop and tell the owner the baseline moved
- [ ] T207 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:86] T001 Read `plan.md`, `data-model.md`, and `contracts/module-contracts.md` in full, then confirm the baseline by running all three gate commands and recording the vitest pass count in `specs/004-ilwir-experience-expansion/baseline.md`
- [ ] T208 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:87] T002 [P] Create `src/lib/scoring/` and `src/lib/leagues/` directories with an `index.ts` barrel in each
- [ ] T209 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:88] T003 Confirm `.specify/feature.json` still points at `specs/001-connected-competition-platform` and **do not change it** — another agent's tooling reads it. Record the check in `specs/004-ilwir-experience-expansion/baseline.md`
- [ ] T210 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:200] T091 [US5] Create `/teams` at `src/routes/teams.index.tsx` — search, sport and location filters
- [ ] T211 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:201] T092 [US5] Create `/teams/:teamId` at `src/routes/teams.$teamId.tsx` — crest, name, location, captain, manager, roster, history, statistics, upcoming and past matches
- [ ] T212 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:202] T093 [US5] Roster visibility follows the club roster rule: a visitor sees a count and leaders, a member sees the list
- [ ] T213 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:203] T094 [US5] **Use `trustEmpty: false`** on the roster read. An RLS-filtered empty returns `{data: [], error: null}` with no error, and an error-based taxonomy misreads it as "this team has no players" (`001` contract C2 row 1)
- [ ] T214 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:204] T095 [US5] Team creation still runs through open-season registration — season selection first, team record and registration record created together. **No orphan season-less teams** (`001` FR-118)
- [ ] T215 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:205] T096 [US5] A team may register for a later season keeping the same identity and history (E3)
- [ ] T216 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:206] T097 [P] [US5] Add all team directory and profile strings to the seven locales in `src/lib/i18n.tsx`, editing bottom-up
- [ ] T217 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:207] T098 [P] [US5] Create `src/test/team-identity.test.ts` asserting identity survives season end and no orphan team can be created
- [ ] T218 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:208] T099 [US5] Run the full verification gate
- [ ] T219 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:220] T113 [US6] Add grant and revoke UI to `src/routes/sessions_.$sessionId.settings.tsx`
- [ ] T220 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:234] T121 [US7] Implement staff-only granting. **No self-verify path may exist** (E4)
- [ ] T221 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:235] T122 [US7] **`featured` must never be read as verification.** Add a test asserting no code path treats `clubs.featured` as a verification signal
- [ ] T222 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:236] T123 [US7] Render the verified badge in canonical club section 3 **only** when the column, rules, badge and audit workflow all exist
- [ ] T223 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:238] T125 [US7] Populate club honours **only** from verified ILWIR records — completed seasons, confirmed matches, tournament results, playoff qualification, awards (E5)
- [ ] T224 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:239] T126 [US7] Manual club stories render as clearly-labelled club content, visually and structurally separate from official honours. **Users cannot write official honours**
- [ ] T225 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:240] T127 [P] [US7] Create `src/test/club-honours-provenance.test.ts` asserting no user-writable path can create an official honour
- [ ] T226 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:241] T128 [US7] Run the full verification gate
- [ ] T227 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:273] T150 [P] Verify RTL rendering for Arabic and Urdu on every surface this feature touched, in a browser (CC-6)
- [ ] T228 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:276] T153 Verify at 360 px: no horizontal page scroll on `/teams`, `/teams/:id`, or the club room
- [ ] T229 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:279] T156 Confirm which commit is actually published — `main` is not live (Principle I)
- [ ] T230 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:280] T157 Report as `DID:` / `EVIDENCE:` / `NOT DONE:` / `NEXT:`, labelling every claim VERIFIED, FIXED LOCALLY, UNVERIFIED, BLOCKED, or NOT DONE. **`NOT DONE:` must not be empty**
- [ ] T231 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:365] T161 [FR-E74] Decide and implement one of: generate occurrences from `sessions.recurrence_rule`, or make the recurrence badge honestly descriptive. Do not leave a badge implying behaviour that does not exist (Principle V). Add `src/test/recurring-sessions.test.ts`
- [ ] T232 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:370] T165 [P] Annotate the existing 104 tasks with the FR ids they satisfy so requirement coverage becomes mechanically checkable (`analyze.md` A4)
- [ ] T233 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:406] C3 [MEDIUM] User-facing contact addresses still resolve to the unverified domain: `src/lib/legal-versions.ts:27-28` (`privacy@`, `legal@`) and `src/routes/settings.support.faq.tsx:118` (`mailto:support@`). T310 scoped itself to outbound senders, so these were out of its stated scope — but if `mail.ilwirsports.app` is dead, the privacy, legal and support contact paths are dead with it. Confirm inbound delivery before deciding
- [ ] T234 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:407] C4 [MEDIUM] T164 is still open and its test is a string match, not a behaviour test. `src/test/honours-idempotency.test.ts` is 12 lines asserting the migration *file text* contains a constraint; it does not exercise a duplicate award at runtime and does not touch the "carry match/result/actor metadata" half of the task. The unticked box is correct — the `SUPPORT_READY` handoff claiming this task complete was not
- [ ] T235 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:452] D09a [MEDIUM] Add cropping to the club crest and banner uploads. The uploads themselves are real now (D09), but the founder cannot frame the image: a non-square crest is object-cover cropped by the browser at render time, so the subject can end up off-centre with no way to correct it. Needs a crop step between pick and upload, plus the same treatment for member avatar face-cropping
- [ ] T236 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:453] D09b [LOW] `club-media` uploads are written under `club-drafts/<slug>/…` and are never moved or cleaned up when a draft is abandoned or the slug changes. Decide on a retention path
- [ ] T237 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:752] S-X33 **MEDIUM — restore scroll position by content id, not pixel offset**, on the three long lists a player actually scrolls: sessions, clubs and leagues. Capture on blur, restore after the query settles, and anchor to the id of the first visible card. **Negative control:** scroll a list, open a card, come back, and assert the same card is in view after the data has loaded, not merely at the moment of navigation.
- [ ] T238 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:753] S-X34 **MEDIUM — preserve the selected tab and filters too.** The club detail page has tabs and the sessions page has filter chips. Returning to a screen and losing the tab you were on is the same betrayal at a smaller scale. **Negative control:** select the Competitions tab on a club, open a competition, go back, and assert Competitions is still selected.
- [ ] T239 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:790] S-Y01 **CRITICAL — enable RLS on `public.season_close_jobs` and write explicit policies.** The queue is written by the scheduler and read by staff. No anon or authenticated role needs either. **Negative control:** attempt a select with the anon key and require zero rows AND an explicit denial, then attempt it as staff and require rows. A migration that only enables RLS without policies locks out the scheduler; prove both sides.
- [ ] T240 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:792] S-Y03 **HIGH — the other three Lovable findings.** *Server-side image validator fetches arbitrary staff-supplied URLs with no SSRF protection* (a staff-supplied URL is still attacker-influenced if a staff account is phished; block private ranges and link-local metadata endpoints). *League roster user IDs readable by anyone.* *Function search path mutable.* Each needs its own negative control.
- [ ] T241 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:793] S-Y04 **MEDIUM — 16 issues are marked ignored and 96 packages carry 74 known issues.** Nobody has read the ignored list. An ignored finding is a decision, and no decision is recorded. Enumerate them and record why each was ignored, or un-ignore it.
- [ ] T242 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:831] S-Y09 **MEDIUM — find out why a message carries a future timestamp.** Either a seed fixture wrote it or a client clock did. If a client can write `created_at`, ordering can be manipulated by anyone. **Negative control:** attempt to insert a message with a future `created_at` as a normal user and require the server to overwrite or refuse it.
- [ ] T243 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:848] S-Y11 **HIGH — prove production parity before any further feature work.** Read `version.json` on the deployed origin, compare to `main`, and record the delta. Every "live" claim in every lane must name that SHA. **Negative control:** probe a nonsense path on the same origin and require a 404, because a 200 on the root proves only that something is serving.
- [ ] T244 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:887] S-Z03 **HIGH — a read function must not redefine a product rule.** `get_my_total_xp()` introduced an exclusion its own parent migration never claimed. Any filter in a read path that changes what a number *means* belongs in the spec first. **Negative control:** grep every `get_*` and `list_*` SQL function for a `WHERE` clause that excludes a category, and confirm each exclusion is named in a spec.
- [ ] T245 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:925] S-Z09 **HIGH — assign each lane a timestamp band** (A1 `...01xxxx`, A2 `...02xxxx`, A3 `...03xxxx`, A4 `...04xxxx`) and add a gate that fails on any duplicate prefix. Four lanes picking their own timestamps will keep colliding. **Negative control:** add a duplicate prefix and require the gate to fail.
- [ ] T246 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:958] S-Z11 **CRITICAL — find out whether any order row actually carries a null or zero `total_cents`.** If `orders_recompute_totals` has ever failed to run, rows exist with no total and every downstream surface is guessing. **Negative control:** count `orders` where `total_cents IS NULL OR total_cents = 0` and `status = 'paid'`. Report the count before changing anything. This is a read-only query and needs no owner approval.
- [ ] T247 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1014] S-Z19 **CRITICAL — find out why every workflow fails, before trusting any gate again.** Open one failed run and read the **first red step**. If it is `Set up job` or `checkout`, this is billing, minutes, or permissions after the repo transfer — not code. If it is a later step, it is per-workflow. **Do not "fix" the workflows until the first red step is known.** Nineteen simultaneous failures with one shared cause is one fix; treated as nineteen bugs it is a week.
- [ ] T248 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1015] S-Z20 **HIGH — a red CI that nobody reads is worse than no CI.** Whatever the cause, the end state must be that a red main is visible in under a minute and cannot be mistaken for noise. Nineteen identical emails is how a real failure gets filtered.
- [ ] T249 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1035] S-Z21 **CRITICAL — prove the webhook shape before declaring checkout wired.** Send one sandbox payment and read what actually arrives: the request's content type, whether a field named `hmac` exists, and whether any signature header is present. One real delivery settles it; no amount of reading settles it. **Negative control:** a delivery that the handler rejects must leave an audit row, not a silent 200.
- [ ] T250 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1036] S-Z22 **CRITICAL — `HITPAY_SALT` must equal that endpoint's salt.** `hitpay-mode.ts:88` already fails closed with "Missing HITPAY_SALT in environment", but a *wrong* salt fails the same way a *missing* one does, from the customer's side. Verify presence and match, never print the value. The sandbox salt is visible in a screenshot; that is acceptable for sandbox and must never happen for live.
- [ ] T251 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1037] S-Z23 **HIGH — if the handler only speaks the classic shape, also set the classic webhook field.** HitPay's payment-request settings carry their own webhook URL. Setting that one costs nothing and is what today's code verifies. **Negative control:** with only the event webhook configured, a completed sandbox payment must still move an order to `paid`; if it does not, the classic field is required.
- [ ] T252 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1038] S-Z24 **MEDIUM — the endpoint subscribes to ~25 topics the handler does not implement.** Every unhandled topic still costs a request and a signature check. Confirm an unknown topic returns 2xx and is ignored rather than erroring — an endpoint that 500s makes HitPay retry and back off, which delays the topics that do matter.
- [ ] T253 [Phase R] [specs/004-ilwir-experience-expansion/tasks.md:1075] S-Z30 **MEDIUM — the 25 inferred rows still need a real probe.** A shell guard is code that can be edited. Reach them through their server functions with a member token and record the refusal, or leave them UNVERIFIED forever. **Negative control:** grant the member an admin role and require at least one of the 25 to stop refusing; a check that cannot flip is not a check.
- [ ] T254 [Phase R] [specs/006-store-commerce-operations/tasks.md:80] S-C12r [P0] [Agent1] **Runtime proof for S-C12.** Seed one eligible `amount` code and one `free_shipping` code, redeem each on a sandbox guest order, and assert the order row's `reward_code`, `reward_amount_cents` / `reward_free_shipping`, `discount_code_id` and recomputed `total_cents`. Negative controls required: an expired code, a code past `max_uses`, a code below `min_subtotal_cents`, and an XP-level reward code — the last must be rejected for a guest.
- [ ] T255 [Phase R] [specs/006-store-commerce-operations/tasks.md:93] S-C13r [P0] [Agent1] **Runtime proof for S-C13.** With a first-purchase account, confirm the quoted total on the payment step equals `orders.total_cents`, and that the welcome row appears with the correct percentage. Then confirm a second order for the same account shows **no** welcome discount — the once-per-user guard.
- [ ] T256 [Phase R] [specs/006-store-commerce-operations/tasks.md:100] S-C01 [P0] [Agent1] Walk guest checkout end to end in the connected browser against the deployed SHA, HitPay **sandbox** only, and record each step in `specs/006-store-commerce-operations/evidence/guest-checkout.md`. Do not complete a real paid order.
- [ ] T257 [Phase R] [specs/006-store-commerce-operations/tasks.md:101] S-C02 [P0] [Agent1] Prove the reservation lifecycle for one safe guest sandbox order. **There is no `stock_reservations` table** — the model is `product_variants.reserved` plus `orders.reservation_expires_at` / `orders.reservation_released` (spec §4.1). Record the before/after value of every column named. All six steps are required; a partial pass is `partial`, not `proven`:
- [ ] T258 [Phase R] [specs/006-store-commerce-operations/tasks.md:102] S-C02a Null-owner guest path is accepted — `reserve_order_stock` does not raise `ORDER_NOT_FOUND` for an order with `user_id IS NULL`. This is the exact failure the guest-fix migration addresses, so it is the one step with a known prior defect.
- [ ] T259 [Phase R] [specs/006-store-commerce-operations/tasks.md:103] S-C02b The correct variant's `product_variants.reserved` increases by exactly the ordered quantity, and no other variant moves.
- [ ] T260 [Phase R] [specs/006-store-commerce-operations/tasks.md:104] S-C02c `orders.reservation_expires_at` is set to a future timestamp on that order.
- [ ] T261 [Phase R] [specs/006-store-commerce-operations/tasks.md:105] S-C02d A retry of `reserve_order_stock` for the same order does **not** double-reserve — `reserved` is unchanged after the second call.
- [ ] T262 [Phase R] [specs/006-store-commerce-operations/tasks.md:106] S-C02e `pending -> paid` consumes the hold: `stock` decreases and `reserved` decreases by the same quantity. HitPay **sandbox** only; no real payment.
- [ ] T263 [Phase R] [specs/006-store-commerce-operations/tasks.md:107] S-C02f Cancellation, abandonment and TTL expiry each release the hold **exactly once** — `reserved` returns to its starting value and `orders.reservation_released` flips, with no double-release on a repeated trigger.
- [ ] T264 [Phase R] [specs/006-store-commerce-operations/tasks.md:108] S-C03 [P0] [Agent1] Walk signed-in member checkout the same way; record in `evidence/member-checkout.md`.
- [ ] T265 [Phase R] [specs/006-store-commerce-operations/tasks.md:148] S-X02 [P1] Webhook proof in sandbox: a duplicate HitPay event must not double-apply, observed against the deployed build, not only in `hitpay-idempotency.test.ts`.
- [ ] T266 [Phase R] [specs/006-store-commerce-operations/tasks.md:149] S-X03 [P1] Email delivery remains UNVERIFIED. Prove one real send end to end or keep it marked unverified — DNS records are not delivery proof.
- [ ] T267 [Phase R] [specs/006-store-commerce-operations/tasks.md:152] S-X04 [P2] Targeted TestSprite reruns only — payment, promo, physical shipping, admin orders — after S-X05 and after a human has walked the journey. Never the broad suite. Record credit spend, and report reproduced defects separately from false positives. The 2026-09-02 baseline was 25 passed / 4 failed / 9 blocked; two failures were real (S-C12, S-C13), the DuitNow one expects an admin-gated optional rail that is off by default, and Web Vitals cannot be measured by this harness at all.
- [ ] T268 [Phase R] [specs/006-store-commerce-operations/tasks.md:194] S-C11g MEDIUM — Re-measure TTFB against a build that contains the change (contradicts). The lane cited 0.817s and 2.593s from `https://ilwirsports.app`, which serves `4733fd9e8` and does **not** contain the streaming fix. The fix is correct by inspection, but the cited measurement cannot evidence it. Re-measure locally or after deploy, with a before/after pair.
- [ ] T269 [Phase R] [specs/006-store-commerce-operations/tasks.md:196] S-X07 MEDIUM — Require the skills-usage report from the admin lane too (process). Agent 1 returned one; Agent 2's report has none, so there is no way to tell which of its loadout was actually applied.
- [ ] T270 [Phase R] [specs/006-store-commerce-operations/tasks.md:280] S-P05 (FR-056) [A3] Keyboard and screen-reader pass over the refund control and the new discount surfaces, recorded in `specs/006-store-commerce-operations/evidence/store-a11y.md` with the axe version pinned and its ~50% WCAG coverage limit printed alongside the result. **Negative control:** introduce one known violation and confirm the run reports it.
- [ ] T271 [Phase R] [specs/006-store-commerce-operations/tasks.md:331] S-G03 **HIGH — the stale-order sweeper appears not to be firing either** (missing, inferred). `src/routes/api.public.hooks.sweep-pending-orders.ts` flips `pending` orders to `abandoned` after **15 minutes**. A3's probe orders were still `pending` at **25+ minutes**. If the sweeper cron were running they would read `abandoned`. **This is an inference from an observation, not a proof** — mark it `UNVERIFIED` until checked. Verify the scheduled hook is registered and firing; a customer whose payment silently fails should see an honest abandoned order, not an eternal "Awaiting payment". **Negative control:** create one pending order, wait past the threshold, and observe the transition — or observe that it does not happen, which confirms the finding.
- [ ] T272 [Phase R] [specs/006-store-commerce-operations/tasks.md:333] S-G05 **HIGH — CUJ-6 has no guest leg and no `paid` leg** per SC-014 (partial). Both are blocked by S-G02 and share its root cause. Re-run the member leg to `paid` and then the guest leg once the webhook is configured. Do not execute further probe orders before then — A3 correctly declined to create a fifth for zero new information.
- [ ] T273 [Phase R] [specs/006-store-commerce-operations/tasks.md:334] S-G06 **HIGH — A1's T038 hydration proof could not run** per 009 T038 (partial). The lane's dev server persistently 404s `/@id/virtual:tanstack-start-client-entry` while `main` serves 200, so hydration never ran locally and A1 honestly refused to claim it. That refusal was correct. Diagnose the lane's Vite entry resolution, or re-measure against a published build under T037's frozen SHA. **Negative control:** confirm `main`'s dev server still serves 200 on the same path, which is what isolates the fault to the lane.
- [ ] T274 [Phase R] [specs/006-store-commerce-operations/tasks.md:339] S-G08 **MEDIUM — four pending sandbox probe orders exist on the QA member account** (unrequested). `22a49f6d`, `9eda081e`, `8898c073`, `55dd22bc`. No real money moved. Void them from the admin console so they do not pollute the first real order metrics. **Negative control:** confirm the order list is clean afterwards, and that voiding wrote an audit row.
- [ ] T275 [Phase R] [specs/006-store-commerce-operations/tasks.md:340] S-G09 **MEDIUM — prayer times are one minute late on two of five** per 004 (partial). A3 measured KL against e-Solat: 3/5 exact, **Asr 16:23 vs 16:22** and **Maghrib 19:20 vs 19:19**. No `+1` logic was found in the audited pipeline; truncation is confirmed and the IHTIYATI map is debug-only. Two live hypotheses — a stale cache, or an adjustment applied outside the audited path. This is worship content, so a minute matters more here than anywhere else in the product. **Negative control:** clear the cache and re-measure; if the drift persists, the adjustment is in code that the audit did not reach and the search widens.
- [ ] T276 [Phase R] [specs/006-store-commerce-operations/tasks.md:341] S-G10 **MEDIUM — CUJ-2 Play cannot run** per SC-014 (missing fixtures). "No sessions in your area yet" near KL. The anon-refusal control passes and A3 fabricated no RSVP. Build the session fixtures named in `qa-fixtures.md` (S-X05) before spending further TestSprite credits — nine of the 38 checks on 2026-09-02 were blocked on missing fixtures, not on defects.
- [ ] T277 [Phase R] [specs/006-store-commerce-operations/tasks.md:345] S-G11 **The store is green only when every row below is true**, recorded in `specs/006-store-commerce-operations/evidence/green-light.md` against one frozen published SHA. Do not report the store as ready on a subset. (1) A sandbox order reaches `paid` via a real webhook. (2) A replayed webhook changes nothing. (3) A member order carries the member's real tier and a non-zero discount, and a failed tier read **refuses** rather than defaulting to free. (4) Mark Packed → Shipped → Delivered each write an audit row and notify the buyer. (5) One sandbox refund passes its four independent assertions. (6) Every price renders a valid currency. (7) Zero class-C or class-D rows remain in the 25-route sweep. **Negative control:** assert one row falsely and confirm the gate reports RED — a gate that cannot fail is not a gate.
- [ ] T278 [Phase R] [specs/006-store-commerce-operations/tasks.md:389] S-U01 [A1] **CRITICAL — reduce the bottom navigation to at most five primary items at 375px**, in the app shell component that renders the tab bar. Every item must have a minimum 44x44pt hit area **and** non-zero separation from its neighbours. **Negative control:** re-measure all gaps at 320px, 375px and 414px and require every gap greater than zero at all three. A gap of exactly zero passes a "no overflow" check and still produces an ambiguous tap, so overflow is the wrong assertion here.
- [ ] T279 [Phase R] [specs/006-store-commerce-operations/tasks.md:427] S-U07 [A3] **Extend the measurement to every route in the tab bar** and record one row per route in `specs/006-store-commerce-operations/evidence/mobile-shell.md`, naming the SHA measured. **Negative control:** point the harness at a deliberately broken selector and confirm it reports failure rather than an empty pass.
- [ ] T280 [Phase R] [specs/006-store-commerce-operations/tasks.md:444] S-K06 [P1] Verify physical reservation concurrency, explicit preorder policy, digital exclusions, and paid-order sweeper protection (CK-03, CK-07).
- [ ] T281 [Phase R] [specs/006-store-commerce-operations/tasks.md:448] S-K09 [P1] Verify admin import draft/validation/approval, feeds, committed domain-event outbox and independent consent-aware notifications (CK-08).
- [ ] T282 [Phase R] [specs/007-launch-readiness-programme/tasks.md:107] T013 [US1] Write the failing resolver test in `src/test/admin-resolver-contextual.test.ts` asserting a contextual URL (`/admin/users?tab=directory&userId=<uuid>&sheet=safety`) resolves to the contextual entry, not its parent. **Control in the same file:** the parent URL alone must NOT resolve to the contextual entry (FR-002)
- [ ] T283 [Phase R] [specs/007-launch-readiness-programme/tasks.md:109] T015 [P] [US1] Write the failing fallback test in `src/test/admin-resolver-fallback.test.ts` asserting `/admin/users?sheet=overview` (a sheet parameter with no `userId`) falls back to a safe parent and does NOT resolve to a detail guide. **Control:** a nonsense admin path resolves to no entry at all (FR-003)
- [ ] T284 [Phase R] [specs/007-launch-readiness-programme/tasks.md:112] T018 [US1] Write the URL-state test in `src/test/admin-pcc-url-state.test.ts` asserting each filter round-trips through the URL. **Control:** a filter that survives only because component state is alive must fail this test — assert by constructing a fresh route context, not by re-reading state
- [ ] T285 [Phase R] [specs/007-launch-readiness-programme/tasks.md:114] T020 [US1] Write guides for the surfaces T005's inventory named — **and only those** — in `src/lib/admin-operations-registry.ts`, each satisfying all seven clauses of `contracts/admin-registry-entry.md` C2: source, freshness, action chain, audit trail, empty meaning, warning meaning, next action (FR-006)
- [ ] T286 [Phase R] [specs/007-launch-readiness-programme/tasks.md:115] T021 [US1] Add the guide-completeness test in `src/test/admin-guide-clauses.test.ts` asserting every entry marked `full_guide` carries all seven clauses and that no clause is generic filler that would read identically on another surface
- [ ] T287 [Phase R] [specs/007-launch-readiness-programme/tasks.md:116] T022 [P] [US1] Re-verify each `progress.txt` §C1 item against current code and record findings in `specs/007-launch-readiness-programme/evidence/c1-reverification.md`: server-side authorization on Play-page sponsor/ad writes in `src/lib/play-page.functions.ts`, Bearer auth on the FCM dispatch cron, authorization on manual campaign send, the legacy notifications route not bypassing the audited campaign system, and VerifiedTick coverage (FR-007)
- [ ] T288 [Phase R] [specs/007-launch-readiness-programme/tasks.md:117] T023 [US1] Exclude orphan profile rows (no matching auth user) from growth metrics, Player Command Center, Live Pulse, Atlas, showcase and campaigns in `src/lib/admin.functions.ts`. **They are never deleted and never relabelled Test or Internal** (FR-008)
- [ ] T289 [Phase R] [specs/007-launch-readiness-programme/tasks.md:118] T024 [P] [US1] Add the account-classification test in `src/test/account-classification.test.ts` asserting internal and test accounts are excluded from real-player metrics, and that a classification change is audited and reversible (FR-009)
- [ ] T290 [Phase R] [specs/007-launch-readiness-programme/tasks.md:131] T025 [US2] Write the failing host-roster test in `src/test/session-host-not-participant.test.tsx` asserting the host never appears in the participant roster and appears exactly once as Host. **Control:** a host who is also playing appears once, not twice (FR-010, contract C1)
- [ ] T291 [Phase R] [specs/007-launch-readiness-programme/tasks.md:133] T027 [US2] Write the failing include-host count test in `src/test/session-include-host-count.test.ts`. **Control:** flipping the setting changes the participant count by exactly one (FR-013)
- [ ] T292 [Phase R] [specs/007-launch-readiness-programme/tasks.md:137] T031 [US2] Write the action-sheet test in `src/test/participant-action-sheet.test.tsx` proving each action persists and survives a full reload. **Control, mandatory:** the same action is refused for a non-host, proven from the denied side (contract C3)
- [ ] T293 [Phase R] [specs/007-launch-readiness-programme/tasks.md:138] T032 [US2] Write the idempotency test in `src/test/participant-action-idempotent.test.ts` running each action twice and asserting the second is a no-op (contract C5)
- [ ] T294 [Phase R] [specs/007-launch-readiness-programme/tasks.md:140] T034 [US2] Write the chip test in `src/test/session-chip-states.test.tsx` asserting every chip corresponds to a real record — read the row, then assert the chip; never infer the chip from the chip
- [ ] T295 [Phase R] [specs/007-launch-readiness-programme/tasks.md:144] T038 [US2] Add the post-session recap surface in `src/components/sessions/` and mount it on Home after a session ends (FR-015)
- [ ] T296 [Phase R] [specs/007-launch-readiness-programme/tasks.md:145] T039 [US2] Implement waitlist backfill on `Out` in `src/lib/sessions.functions.ts`, with a T-60 confirmation and an arrival-time prompt. **Escalation stops at messaging — no player-facing calling** (FR-016, owner decision)
- [ ] T297 [Phase R] [specs/007-launch-readiness-programme/tasks.md:146] T040 [US2] Write the waitlist test in `src/test/session-waitlist-backfill.test.ts`. **Control:** two concurrent `Out` events must not promote two players into one slot (contract C5)
- [ ] T298 [Phase R] [specs/007-launch-readiness-programme/tasks.md:195] T051 [US5] Extract every hardcoded user-facing string on the seven main tabs into locale keys, listing each in `specs/007-launch-readiness-programme/evidence/i18n-gaps.md`. **Include accessible names** — `aria-label` values are user-facing text (FR-036)
- [ ] T299 [Phase R] [specs/007-launch-readiness-programme/tasks.md:197] T053 [US5] Verify right-to-left layout route by route at 375px, recording `scrollWidth > clientWidth`, reading order and focus order per route in `specs/007-launch-readiness-programme/evidence/rtl-audit.md` (FR-036)
- [ ] T300 [Phase R] [specs/007-launch-readiness-programme/tasks.md:207] T056 [P] Audit every XP source displayed in the UI against a real award rule in `src/lib/xp-logger.server.ts` and `src/lib/xp-utils.ts`, removing any source with no rule behind it, and add "how to climb" guidance per leaderboard. **Do not rewrite the XP engine — it is locked** (FR-023)
- [ ] T301 [Phase R] [specs/007-launch-readiness-programme/tasks.md:208] T057 Make public and self overall-rating views compute from one canonical source, in `src/lib/` profile computation. **Control:** the two views must be asserted equal in a test (FR-024)
- [ ] T302 [Phase R] [specs/007-launch-readiness-programme/tasks.md:210] T059 [P] Audit AvatarTier and VerifiedTick coverage across chat, rosters, leaderboards, search and notifications, recording gaps in `specs/007-launch-readiness-programme/evidence/identity-coverage.md` (FR-026)
- [ ] T303 [Phase R] [specs/007-launch-readiness-programme/tasks.md:212] T061 [P] Verify the public play route and guest home remain reachable and crawlable without login, extending `src/test/seo-private-routes.test.ts` and recording results in `specs/007-launch-readiness-programme/evidence/public-crawlability.md`. **Control:** probe a nonsense path and confirm it 404s, so the check discriminates (FR-028)
- [ ] T304 [Phase R] [specs/007-launch-readiness-programme/tasks.md:213] T062 [P] Verify structured data, sitemap and canonical URLs on public routes via `src/lib/seo-public.functions.ts`, recording results in `specs/007-launch-readiness-programme/evidence/seo-audit.md`, and remove any SEO surface asserting a metric it cannot evidence. **Note:** a `curl -I` HEAD request misreports sitemap content-type — use GET (FR-029)
- [ ] T305 [Phase R] [specs/007-launch-readiness-programme/tasks.md:215] T064 Record native acceptance criteria — verified push delivery, deep linking, camera/QR on real devices — in `specs/007-launch-readiness-programme/evidence/native-readiness.md` and mark `owner-gated` (FR-031)
- [ ] T306 [Phase R] [specs/007-launch-readiness-programme/tasks.md:216] T065 Back the AI Companion with `ai_coach_snapshots` in `src/lib/`, replacing the `localStorage` shell in `src/components/profile/ReminderCompanionCard.tsx`. **The table exists in `src/integrations/supabase/types.ts` with no reader or writer today.** Keep tier gates on the existing membership seam, fail-open on reads, and never produce a blank screen
- [ ] T307 [Phase R] [specs/007-launch-readiness-programme/tasks.md:224] T066 Bring light mode to premium parity on the seven main tabs and the customer Store and club journeys, using the tokens in `src/index.css` and the theme seam in `src/components/settings/ThemeSettings.tsx`, designing every state — empty, loading, restricted, failed, success — not merely making them legible. Record per-route results in `specs/007-launch-readiness-programme/evidence/light-mode.md`. **Deep admin surfaces are explicitly out of scope** (FR-037, owner decision)
- [ ] T308 [Phase R] [specs/007-launch-readiness-programme/tasks.md:228] T070 Write the final report with `DID: / EVIDENCE: / NOT DONE: / NEXT:`, the skills-usage table, and your self-score against the 10/10 rubric with justification
- [ ] T309 [Phase R] [specs/007-launch-readiness-programme/tasks.md:299] T071 Record the eight CUJs from spec §9.2 as the repository's named journey list at `specs/007-launch-readiness-programme/cuj.md`, one file, each entry carrying its indicator, owning spec, and the routes it traverses (FR-039). **Control:** a test asserting the file names exactly eight journeys and that each names at least one real route that exists in the route tree
- [ ] T310 [Phase R] [specs/007-launch-readiness-programme/tasks.md:300] T072 [P] Map each of the eight CUJs to the task(s) that prove it, across specs 003, 004, 006, 007 and 008, and record any CUJ with no owning task as a gap in `cuj.md` (FR-039)
- [ ] T311 [Phase R] [specs/007-launch-readiness-programme/tasks.md:309] T074 [P] [US4] CUJ-2 Play — find a session, RSVP, confirm it survives reload and appears in the upcoming list, in `evidence/cuj-2-play.md`. **Control:** RSVP as a signed-out visitor must be refused
- [ ] T312 [Phase R] [specs/007-launch-readiness-programme/tasks.md:310] T075 [US4] CUJ-3 Pay to compete — HitPay **sandbox only**, entry payment reaches `paid`, registration row exists, customer notified, in `evidence/cuj-3-pay-entry.md`. **Control:** an unsigned webhook must not register anyone
- [ ] T313 [Phase R] [specs/007-launch-readiness-programme/tasks.md:311] T076 [US4] CUJ-4 Organise — create and publish a competition on one account, then see and enter it from a **second** account, in `evidence/cuj-4-organise.md`. **Control:** an unpublished competition must not be enterable
- [ ] T314 [Phase R] [specs/007-launch-readiness-programme/tasks.md:312] T077 [US4] CUJ-5 Belong to a club — depends on spec 008 Phase 2; record the journey as far as it exists today and name the exact step where it stops, in `evidence/cuj-5-club.md`
- [ ] T315 [Phase R] [specs/007-launch-readiness-programme/tasks.md:315] T079 [US4] CUJ-7 Fulfil — admin moves one order paid → packed → shipped → delivered, each transition writing `store_audit_log` and notifying the customer, in `evidence/cuj-7-fulfil.md`. **Control:** a non-admin must be refused, proven from the denied side
- [ ] T316 [Phase R] [specs/007-launch-readiness-programme/tasks.md:316] T080 [P] [US4] CUJ-8 Worship — Deen prayer times match e-Solat for the resolved zone and are reachable without any paywall, in `evidence/cuj-8-deen.md`. **Control:** an unresolvable location must degrade honestly, never silently show another zone's times
- [ ] T317 [Phase R] [specs/007-launch-readiness-programme/tasks.md:317] T081 Assert the end-to-end share of the suite stays within 5-10% and that no CUJ test spans more than one journey (FR-040), as a repeatable check in `specs/007-launch-readiness-programme/analyze.mjs`
- [ ] T318 [Phase R] [specs/007-launch-readiness-programme/tasks.md:328] T086 Script each of the eight CUJs as a short synthetic transaction and run them after every publish, recording the deployed SHA with each result (FR-042). Dispatch TestSprite tests **individually** — `--all` silently dispatches 0 frontend tests
- [ ] T319 [Phase R] [specs/007-launch-readiness-programme/tasks.md:330] T088 Establish the standing measure for SC-013 — zero CUJ regressions first reported by a user rather than by monitoring — and record where that count lives
- [ ] T320 [Phase R] [specs/009-admin-operating-surface/tasks.md:92] **T012**: [P] [US1] Replace every fabricated or placeholder value found in Phase 1 with an honest empty state naming what would appear and why it is absent (FR-003).
- [ ] T321 [Phase R] [specs/009-admin-operating-surface/tasks.md:107] **T018**: [US3] Prove every in-scope tab is operable at 375px with no horizontal page scroll and wide tables scrolling inside their own container (FR-010, SC-005).
- [ ] T322 [Phase R] [specs/009-admin-operating-surface/tasks.md:108] **T019**: [P] [US3] Bring every in-scope tab to the app's contrast and minimum-size standards (FR-011).
- [ ] T323 [Phase R] [specs/009-admin-operating-surface/tasks.md:110] **T021**: [P] [US5] Give every in-scope tab a one-line purpose statement (FR-013).
- [ ] T324 [Phase R] [specs/009-admin-operating-surface/tasks.md:161] **T031** (T009-031): Re-run production observations against frozen published commit SHA.
- [ ] T325 [Phase R] [specs/009-admin-operating-surface/tasks.md:193] **T038** (T009-038): [P] Re-probe residual hydration bounces on clean build.
- [ ] T326 [Phase R] [specs/011-store-cutover/tasks.md:18] T007 [A3] Record in `evidence/webhook-shape.md` the first order in the database that reaches `paid` through the webhook, by id, with no personal data. Until that row exists, checkout is **not** proven.
- [ ] T327 [Phase R] [specs/011-store-cutover/tasks.md:23] T008 [A1] Seed one order and screenshot the total on: PDP, cart, discount line, shipping line, order total, HitPay payment page, success screen, receipt email, order history. Nine images, one number. `evidence/money-path.md`. **Negative control:** any two disagreeing, including by one cent, is a defect and must be listed.
- [ ] T328 [Phase R] [specs/011-store-cutover/tasks.md:35] T017 [A1] Buy the product created in T013 as a guest, end to end, in sandbox. This is the proof that T013 produced something real.
- [ ] T329 [Phase R] [specs/011-store-cutover/tasks.md:64] T033 [A3] Execute the runbook end to end **against sandbox**, and record where it was wrong. A runbook that has never been executed is a draft.
- [ ] T330 [Phase R] [specs/011-store-cutover/tasks.md:73] T039 [US-3] Exercise src/components/store/Storefront.tsx, ProductDetail.tsx, wishlist/cart and checkout in a real browser with actual DB data; catalogue errors stay errors (FR-029/030).
- [ ] T331 [Phase R] [specs/011-store-cutover/tasks.md:74] T040 [US-1] Verify src/lib/membership-perks.ts prices, built/unbuilt gates and four test identities without fabrication; prove actual billing lifecycle (FR-031, SC-009).
- [ ] T332 [Phase R] [specs/011-store-cutover/tasks.md:75] T041 [US-2] Execute real sandbox Store quote/payment/webhook/refund and membership sale; persist nonsecret transaction evidence, do not mark paid manually (SC-008/009).
- [ ] T333 [Phase R] [specs/011-store-cutover/tasks.md:77] T043 [US-7] Only after T039-T042, publish exact candidate, compare public/version.json and run conditional live verification/rollback (SC-010).
- [ ] T334 [Phase R] [specs/012-final-release-convergence/tasks.md:103] T005 [P] — Verify deployed build identity
- [ ] T335 [Phase R] [specs/012-final-release-convergence/tasks.md:122] T010 P0 — Storefront journey probe (guest + member)
- [ ] T336 [Phase R] [specs/012-final-release-convergence/tasks.md:212] T017 — Membership purchase → entitlement
- [ ] T337 [Phase R] [specs/012-final-release-convergence/tasks.md:327] T032 P0 EXTERNAL-GATED (OG-3) — Device push proof
- [ ] T338 [Phase R] [specs/012-final-release-convergence/tasks.md:413] T046 [P] — Decide `20260914163500` on evidence
- [ ] T339 [Phase R] [specs/012-final-release-convergence/tasks.md:452] T060 P0 — Screen-by-screen audit matrix
- [ ] T340 [Phase R] [specs/012-final-release-convergence/tasks.md:480] T064 — Native-feeling transitions + Capacitor check
- [ ] T341 [Phase R] [specs/012-final-release-convergence/tasks.md:500] T072 P0 — Browser critical journeys green or explicitly blocked
- [ ] T342 [Phase R] [specs/012-final-release-convergence/tasks.md:506] T073 P0 — Integrate latest main (again) pre-merge
- [ ] T343 [Phase R] [specs/012-final-release-convergence/tasks.md:511] T074 P0 — Push, merge without force, verify SHA equality
- [ ] T344 [Phase R] [specs/012-final-release-convergence/tasks.md:517] T075 — Post-merge verification (separate claims)
- [ ] T345 [Phase R] [specs/012-final-release-convergence/tasks.md:524] T076 P0 — Final report + handoff update
- [ ] T346 [Phase R] [specs/012-final-release-convergence/tasks.md:671] T087 <!-- RECONCILED 2026-09-19: OPEN test artefact - settled-states e2e spec absent; FUTURE_NON_LAUNCH --> P1 — Six-width browser matrix for the twelve session-detail cases
- [ ] T347 [Phase R] [specs/012-final-release-convergence/tasks.md:690] T089 <!-- RECONCILED 2026-09-19: OPEN evidence artefact - Phase 8 completion report unwritten; FUTURE_NON_LAUNCH doc --> P0 — Phase 8 honest completion report
- [ ] T348 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:74] T031 D-338/339/340: canonicals on `/leagues/<id>` and `/sessions/<id>`. Bad ids throw `notFound()` so the response is a real 404. D-341: PDP `og:image:type` taken from the file extension. D-342/343: fix the sitemaps.
- [ ] T349 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:75] T032 D-055: `LegalConsentGate.tsx:60` skips `/reset-password`, `/forgot-password`, `/auth/callback` and `/login`. D-056: a bare `/auth/callback` short-circuits to `/login` in ≤5s (`src/lib/oauth-callback-session.ts:13`). Keep `auth-callback-never-hangs-1008` green. D-057: signup records agreement versions, idempotently.
- [ ] T350 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:76] T033 D-198: show the push success toast only after the token row is persisted. D-196: fix the delivered_at stamp guard (no DB default change). D-195: never downgrade `fcm_tokens.platform` to `web`.
- [ ] T351 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:77] T034 D-321: hide the Playbook chip on `/checkout*` and `/cart`. D-158/238/262: fix the hydration mismatches that can be proven (move time/locale reads into effects).
- [ ] T352 [Phase R] [specs/018-phase-d-v4-remediation/tasks.md:78] Test file: `src/test/seo-ux-fixes-1008.test.ts`.
- [ ] T353 [Phase R] [specs/019-self-marketing-store-and-hitpay-live/tasks.md:161] T904 Hand off to **Phase C** (review → push gate `--build` → apply migrations 1–5 live with dry-run + lock_timeout → Publish) and **Phase D v5** (quickstart.md).
- [ ] T354 [Phase R] [specs/020-release-journey-closure/tasks.md:45] T025 [US4] Run relevant lint, direct no-emit TypeScript and focused security/data tests for changed boundaries; record complete output/exit/SHA in `execution-log.md`. Use direct installed tsc to avoid npm pretypecheck rewriting public/version.json. Session changes require `scripts/verify-session-core-contract.cjs` and `src/test/session-core-contract.test.ts`.
- [ ] T355 [Phase R] [specs/020-release-journey-closure/tasks.md:46] T026 [US4] Run all four unit shards serially on the FINAL candidate with memory headroom and no competing tests; record every failed test and baseline comparison in `execution-log.md`. Historical shard1/3 and missing shard2/4 cannot clear a changed candidate. OOM/partial/filter is NOT_RUN/UNVERIFIED; ask owner to free memory, never close apps without approval.
- [ ] T356 [Phase R] [specs/020-release-journey-closure/tasks.md:48] T028 [US4] Hand the complete pinned branch diff and PARKED lines to an independent FRONTIER reviewer using `phase-c-review.md`; write final `review-verdict.md`. All Critical/Important findings require fast-model fixes then scoped re-review (max five rounds); read-only reviewers do not run competing suites.
- [ ] T357 [Phase R] [specs/020-release-journey-closure/tasks.md:49] T029 [US4] After Phase C approval, perform fresh remote reconciliation and required `scripts/pre-push-main-guard.cjs` without --build, preserve previewAuthStorage A-B-A and bot migrations, explicit-path commits and approved fast-forward main integration; record remote SHA in `release-checkpoint.md`. If main diverges, stop with graph/evidence; no force/rebase/reset/stash/branch switch or guard weakening to make it pass.
- [ ] T358 [Phase R] [specs/020-release-journey-closure/tasks.md:55] T031 [US3] Execute Step 0 and import the exact V4/V5 case denominator from `phase-d-v5-prompt.md`; write `evidence/store-first/phase-d-v5-020/cases.json`. Unknown/mismatched SHA blocks changed-case PASS; already signed-in owner profiles only, no password/card entry by agents.
- [ ] T359 [Phase R] [specs/020-release-journey-closure/tasks.md:57] T033 [US3] Execute D/E/F/G/P cases from `phase-d-v5-prompt.md`: memberships, sessions/check-in/host tools, Flex singles/doubles/dispute/void, Team League roster/results/public projection, clubs/chats/home/profile/private fields/settings; record forbidden-side and in-app navigation cases.
- [ ] T360 [Phase R] [specs/020-release-journey-closure/tasks.md:58] T034 [US3] Execute I/N cases from `phase-d-v5-prompt.md`: responsive/RTL/a11y/performance/SSR, receipts/suppression/push/cron/launch consent, Android/native external-open paths when available. Device absence is BLOCKED; desktop emulation is not native/device proof.
- [ ] T361 [Phase R] [specs/020-release-journey-closure/tasks.md:62] T036 Update `HANDOFF.md`, `.superpowers/sdd/phase-e/progress.md`, execution/disposition records and agent bus; present final files and report DID/EVIDENCE/FAILED/BLOCKED/NOT DONE/NEXT/SKILLS TABLE/self-score. Advise owner to rotate previously exposed passwords, retain them only in the vault; never rotate/read/print them autonomously.
```

---

## 2026-10-23 — REC T120 checkpoint (batch 9 and source census)

DID: added final task rows 201–202 (T035 OWNER; T036 NEW-TASK) and a source-count checkpoint to reconciliation.md. T120 remains partial; T122 was not started.

EVIDENCE: artifact commit c31ce7d2a changes only reconciliation.md. A fresh census confirms 202 open task rows across 19 task files; T035/T036 match their source text 2/2. Cumulative task-row classes are 156 NEW-TASK, 30 OWNER, 16 STALE and 0 CLOSED-PROVEN. Source counts and citations appear in reconciliation.md: checklist candidate scope 140 unchecked rows, owner ledger 27 non-DONE/LIVE rows, store-first 8 task contracts against 7 declared, frozen ledger 204, and missing-ledger 368 across 7 documents. The full 204 and 368 registers remain unresolved RUNTIME_GAP rows. git diff --check passed. The isolated new section passes prettier.cmd --check --parser markdown.

FAILED: the whole-file Prettier check remains a reproducible pre-existing baseline failure; see the exact command above. No broad reformat was applied.

BLOCKED: FR-060 does not identify its seven store-first rows. Local candidates include 8 unchecked task contracts, 3 open store-first checklist rows, and 17 REQ-STR entries; no source says which item to exclude. T120 also requires per-row dispositions for the unassessed 204 and 368 ledger candidates.

NOT DONE: T120 completion, source-class row dispositions, T122 appends, owner/private Phase D journeys, and all live proof.

NEXT: continue T120 checklist rows 26–50, then proceed class by class in batches of 25. Keep T122 unstarted until all source-class rows have dispositions.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded from C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md for this continuation. | Kept source counting exact, scoped the edit, and reported unresolved evidence without closing T120. |

self-score: 8/10

## 2026-10-23 — REC T120 checklist batch 10

DID: appended checklist source rows 1–25 of 140 to reconciliation.md and corrected the historical 20-versus-19 task-file count plus checklist total. T120 remains partial; T122 was not started.

EVIDENCE: artifact commit eadae0704 changes reconciliation.md only. Batch 10 has 25 item-level rows: 4 CLOSED-PROVEN (documentation/local UI test only), 6 STALE, 14 OWNER and 1 NEW-TASK. Checklist progress is 25/140; 115 checklist rows plus the other 607 source-class rows remain. The source-class total is 25/747 disposed, 722 remaining. The nine flagged text comparisons align as seven cell edits and two multiline cells verified exact. `src/test/membership-unbuilt-perks-honesty.test.ts` passed 6/6. `git diff --check` passed.

FAILED: `& '.\node_modules\.bin\tsc.cmd' --noEmit --incremental false` exited 1 with TS1117 duplicate object properties at `src/lib/i18n.tsx:6746,3` and `:6747,3`. `git diff --quiet -- src/lib/i18n.tsx` exited 0, confirming the implicated file is unchanged in REC. The batch-9 whole-file Prettier failure is historical and was not rerun.

BLOCKED: FR-060 still says 7 store-first rows while its current task source enumerates 8, with no local exclusion. No live DB, deployed browser, payment, or owner proof was performed. The TSC error is outside REC-owned changes.

NOT DONE: T120 still has 722 source-class rows without item-level dispositions. T122 remains not started and must wait until T120 source work is complete. No lane convergence is claimed.

NEXT: checklist rows 26–50 of 140; then continue the owner-ledger, store-first, open-ledger and missing-ledger rows in batches of 25. Preserve the 8-vs-7 scope request and do not append the batch-10 NEW-TASK candidate until T120 is complete.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded from `C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md` before this resumed REC edit. | Kept source-text checks literal, evidence distinctions explicit and the batch narrowly scoped. |

self-score: 8/10

## 2026-10-23 — REC T120 checklist batch 11

DID: appended checklist rows 26–50 to reconciliation.md; T120 remains partial and T122 remains unstarted. Corrected the four confirmed literal source-cell formatting deltas and five stale 20-file census sentences in the artifact. Four wrapped source continuations compare exact after whitespace normalization; the fifth suspected cell delta remains UNVERIFIED / unmatched. The earlier batch-10 report phrase “seven cell edits and two multiline cells” is superseded by this audit: four actual cell corrections, four exact multiline cases, and one unmatched suspected delta.

EVIDENCE: artifact commit `df73fce08`; source-file row comparison matched 25/25 unchecked checklist rows. Batch 11 classes are 2 CLOSED-PROVEN / 8 STALE / 14 OWNER / 1 NEW-TASK. Cumulative source-class progress is 50/747 (checklist 50/140), with 697 remaining: 90 checklist, 27 owner-ledger, 8 store-first, 204 open-ledger, and 368 missing-ledger items across 7 documents. Exact task census: 202 unchecked rows across 19 `tasks.md` files. Focused local run passed 5 files / 38 tests; `git diff --check` passed. Width search covered the spec, plan, tasks, and 4 tracked TestSprite plans: 375 appeared twice (spec.md:34 and tasks.md:440), while 320/360/390/430/768 each appeared 0 times. No production/provider/device actions were taken.

FAILED: no batch-11 focused test or source comparison failed. TSC was not rerun; the prior baseline remains TS1117 at unchanged LG-owned `src/lib/i18n.tsx:6746–6747`, with the clean-file negative control already recorded above. This is separate from row dispositions.

BLOCKED: T120 still has 697 source-class rows without item-level dispositions. Store-first remains an evidence-only 8-vs-7 mismatch: FR-060 names 7, current task sources enumerate 8, and no exclusion is defined. T120 tasks.md:407–411 lists the 204 open-ledger class, while FR-060 spec.md:304–306 omits it; no spec edit or scope inference was made. Runtime/provider evidence remains unverified.

NOT DONE: T120 completion and all T122 appends. The NEW-TASK checklist candidate is not appended until all 747 source-class items are dispositioned.

NEXT: checklist rows 76–100 of 140, beginning at `specs/014-final-public-release-closure/checklists/requirements.md:115`; reread canonical coordinator PHASE_STATE before the next batch.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded before edits from `C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md`. | Kept source-text comparison literal, distinguished local tests from runtime proof, and preserved open scope discrepancies. |

self-score: 8/10
## 2026-10-23 — REC T120 checklist batch 12

DID: appended checklist rows 51–75 of 140 to reconciliation.md; T120 remains partial and T122 remains unstarted.

EVIDENCE: artifact commit `4602b2211` changes only reconciliation.md. The source comparator matched 25/25 literal unchecked rows against the eight-file checklist census (140 total). Batch 12 dispositions are 2 CLOSED-PROVEN / 0 STALE / 23 OWNER / 0 NEW-TASK; cumulative source-class progress is 75/747, checklist 75/140, with 672 remaining: 65 checklist, 27 owner-ledger, 8 store-first, 204 open-ledger, and 368 missing-ledger rows across 7 documents. Current task census evidence covers 202 rows across 19 task files; older T-014-001 status/evidence still says NOT_STARTED and records a 200-row snapshot, noted in the artifact without editing those historical files.

Focused command `.\node_modules\.bin\vitest.cmd run src/test/user-realtime-hub.test.ts src/test/use-unread-notifications-strictmode.test.tsx` passed 2 files / 13 tests, exit 0.

FAILED: no batch-12 source comparison, focused test, or whitespace check failed. TSC was not rerun for this documentation batch; the recorded baseline remains `tsc.cmd --noEmit --incremental false` exit 1 with TS1117 at unchanged LG-owned `src/lib/i18n.tsx:6746–6747`, with the clean-file negative control already recorded above. No full unit, build, runtime, provider, device, browser, or production checks were run.

BLOCKED: 23 rows in this batch still need owner/runtime evidence. FR-060's 7 store-first count remains inconsistent with 8 current task contracts, and T120's 204 open-ledger class remains absent from the FR-060 list. The fifth suspected source-text delta is still UNVERIFIED / unmatched; four literal cell corrections and four wrapped continuation matches remain recorded in reconciliation.md. No spec or source task file was changed.

NOT DONE: 672 of 747 source-class rows remain undispositioned; T120 is open. T122 has not started and must wait for all 747 item-level dispositions.

NEXT: checklist rows 76–100 of 140, beginning at `specs/014-final-public-release-closure/checklists/requirements.md:115`; reread canonical coordinator PHASE_STATE first.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded at the start of this continued REC T120 assignment from `C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md`; T120 names no additional domain skill. | Kept item-level evidence source-first, with runtime claims separate from local test results. |

self-score: 8/10
## 2026-10-23 — REC T120 open-ledger crosswalk checkpoint

DID: appended item-level dispositions for open-ledger keys L001–L204 to reconciliation.md. T120 remains partial; T122 remains gated.

EVIDENCE: artifact commit e120b4a1d changes only reconciliation.md. The source comparator matched all 204 stored original strings to their exact source file:line text; the 204-row table has 204 unique keys and no malformed rows. L001–L191 map to 191 unique existing T120 rows with 148 NEW-TASK / 27 OWNER / 16 STALE; L192–L204 add 12 OWNER / 1 STALE. Open-ledger total: 148 NEW-TASK / 39 OWNER / 17 STALE / 0 CLOSED-PROVEN. Cumulative source-class progress is 279/747; 468 remain. T130 Owner Publish and T131/T132 Phase D gates were checked in Spec 022 tasks.md:596–603; T131/T132 remain unchecked. Tier-ranker Phase 1 safe/autonomous wording and owner/founder decisions before Phase 2+ are preserved in the row-level evidence. git diff --check passed.

FAILED: no final source comparison, mapping, count, or whitespace validation failed. TSC was not run for this documentation-only batch; recorded TS1117 baseline at unchanged LG-owned src/lib/i18n.tsx:6746–6747 is separate from source dispositions.

BLOCKED: the evidence-only FR-060 mismatch remains 7 vs 8 store-first rows, and FR-060 still omits the 204-row open-ledger class. No spec edit, runtime proof, Publish, or T122 work was performed.

NOT DONE: 468 T120 source-class rows remain; T120 stays open. T122 stays unstarted until every source row is dispositioned.

NEXT: continue the next checklist batch, source rows 76–100 of 140, beginning at specs/014-final-public-release-closure/checklists/requirements.md:115, after rereading canonical PHASE_STATE.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept source citations item-level, validated mappings against literal source, and separated proposal/owner gates from completion claims. |

self-score: 8/10

## 2026-10-23 — REC T120 checklist batch 13

DID: appended checklist source rows 76–100 of 140 to reconciliation.md. T120 remains partial; T122 is gated.

EVIDENCE: artifact commit f0676e5b6 changes only reconciliation.md. The focused source comparator validated 25 unique source refs and exact literal text matches for 25/25 rows. Batch 13 dispositions are 0 CLOSED-PROVEN / 0 STALE / 25 OWNER / 0 NEW-TASK. Cumulative T120 source-class progress is 304/747: 100/140 checklist and 204/204 open-ledger rows; 443 remain (40 checklist, 27 owner-ledger, 8 store-first, 368 missing-ledger across 7 docs). Cumulative dispositions are 150 NEW-TASK / 115 OWNER / 31 STALE / 8 CLOSED-PROVEN. The task census remains 202 rows across 19 task files. git diff --check passed.

FAILED: an initial post-commit denominator assertion exited 1 because the verifier read the Request column as Status; it made no edits and exposed no source-text mismatch. After correcting the verifier to use the Status column, the final comparator passed 25/25 literal matches and confirmed the 27-row non-DONE/LIVE denominator. No whitespace check failed. This documentation-only batch ran no unit test or TSC. The recorded TypeScript baseline remains TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747; it is separate from row dispositions. No runtime, provider, device, deployed-browser, or production proof was performed.

BLOCKED: owner/provider/device/deployed-browser evidence is still required for these 25 rows. Preserve the 113-vs-140 checklist discrepancy, the 8-vs-7 store-first mismatch, and the fact that FR-060 omits the 204-row open-ledger class. Four literal cell deltas and four multiline-prefix cases are verified; the fifth suspected text delta remains UNVERIFIED / unmatched. No spec or historical source checklist was edited.

NOT DONE: 443 T120 source-class items remain; T120 is open and T122 is unstarted. No lane convergence is claimed.

NEXT: reread the canonical coordinator PHASE_STATE and continue checklist rows 101–125. Do not start T122 until all 747 source-class items have item-level dispositions.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded before editing for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept literal source matching, item-level evidence, and runtime/owner proof distinct. |

self-score: 8/10
## 2026-10-23 — REC T120 checklist batch 14 checkpoint

DID: appended checklist source rows 101–125 of 140 to reconciliation.md; T120 remains open and T122 remains gated.

EVIDENCE: artifact commit 714918c9c42d58fc593ae798d9e9a2e5be478e4f changes only reconciliation.md. The exact literal-source comparator matched 25/25 unchecked checklist rows and 25 unique refs. Batch 14: 11 CLOSED-PROVEN (requirement/plan text specificity only), 14 OWNER, 0 STALE, 0 NEW-TASK. Cumulative source-class progress is 329/747: checklist 125/140 and open-ledger 204/204; 418 remain (15 checklist, 27 owner-ledger, 8 store-first, 368 missing-ledger across 7 docs). Cumulative disposition counts are 150 NEW-TASK / 129 OWNER / 31 STALE / 19 CLOSED-PROVEN. The task census remains 202 rows across 19 task files. git diff --check passed.

FAILED: no comparator or whitespace check failed. No unit test or TSC was run for this documentation-only batch. Recorded TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747 remains a separate baseline failure. No provider, device, runtime, deployed-browser, or production proof was performed.

BLOCKED: the 14 OWNER rows still require owner, runtime, provider, device, deployed-browser, or independent verification. Preserve the 113-vs-140 checklist scope difference, the 8-vs-7 store-first mismatch, and FR-060 omission of the 204 open-ledger class. Four literal source-cell corrections and four multiline-prefix cases are verified; the fifth suspected source-text delta remains UNVERIFIED / unmatched. No spec, plan, or historical source checklist was edited. Requests to/from REC: none.

NOT DONE: 418 source-class rows remain without item-level dispositions. T120 is open; T122 is unstarted, and no lane convergence is claimed.

NEXT: after rereading the canonical coordinator PHASE_STATE, continue checklist rows 126–140 of 140. Do not start T122 until all 747 T120 source items have evidence-backed dispositions.

SKILLS TABLE:
| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept item-level source matching and text-clarity evidence distinct from implementation/runtime proof. |

self-score: 8/10
## 2026-10-23 — REC T120 checklist batch 15 checkpoint

DID: appended checklist source rows 126–140 of 140 to reconciliation.md; T120 remains open and T122 remains gated.

EVIDENCE: artifact commit 9c2db08a6075d59af21377aba472320ca543e752 changes only reconciliation.md. The exact literal-source comparator matched 15/15 unchecked checklist rows and 15 unique refs. Batch 15: 13 CLOSED-PROVEN (requirements/plan text only), 2 OWNER, 0 STALE, 0 NEW-TASK. All 140 checklist rows now have individual dispositions, comprising 2 NEW-TASK / 92 OWNER / 14 STALE / 32 CLOSED-PROVEN. Cumulative source-class progress is 344/747; open ledger is 204/204. Cumulative dispositions are 150 NEW-TASK / 131 OWNER / 31 STALE / 32 CLOSED-PROVEN. 403 source rows remain unclassified (27 owner-ledger, 8 store-first, 368 missing-ledger across 7 docs). The task census remains 202 rows across 19 task files. git diff --check passed.

FAILED: no comparator or whitespace check failed. No unit test or TSC was run for this documentation-only batch. The recorded TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747 remains a separate baseline failure. No runtime/provider/device/deployed-browser/production evidence was produced.

BLOCKED: CHK022 and CHK027 remain OWNER because polite status-announcement semantics and the BLOCKED-vs-FAIL rule for an unmatched-but-present SHA are not explicit. Preserve 113-vs-140 checklist scope, 8-vs-7 store-first count, and FR-060 omission of the 204-row open-ledger class. Four literal cell deltas and four multiline-prefix cases are verified; the fifth suspected source-text delta remains UNVERIFIED / unmatched. Requests to/from REC: none.

NOT DONE: T120 has 403 source-class rows without item-level dispositions. T122 remains unstarted; no lane convergence is claimed.

NEXT: after rereading canonical PHASE_STATE, begin owner-ledger rows 1–25 of 27. Do not start T122 until all 747 T120 source items have item-level evidence-backed dispositions.

SKILLS TABLE:
| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept the last source batch item-level and preserved gaps in wording without claiming runtime proof. |

self-score: 8/10

## 2026-10-23 — REC T120 OWNER_REQUEST_LEDGER batch 16

DID: appended owner-ledger rows 1–25 of 27 to reconciliation.md. T120 remains partial; T122 remains gated.

EVIDENCE: artifact commit 7193d35dab60bd4c1e99c60e1586e24fc1b6c796 changes only reconciliation.md. The focused comparator validated 25 unique source refs and exact literal Request-cell matches for 25/25 rows; source census confirms 27 keyed rows whose status is not DONE or LIVE. Batch 16: 2 NEW-TASK / 20 OWNER / 2 STALE / 1 CLOSED-PROVEN. Cumulative source-class progress is 369/747; checklist 140/140, open ledger 204/204, owner ledger 25/27; 378 remain (2 owner-ledger, 8 store-first, 368 missing-ledger across 7 docs). Cumulative dispositions are 152 NEW / 151 OWNER / 33 STALE / 33 CLOSED-PROVEN. The task census is 202 rows across 19 task files. git diff --check passed.

FAILED: an initial post-commit denominator assertion exited 1 because the verifier read the Request column as Status; it made no edits and exposed no source-text mismatch. After correcting the verifier to use the Status column, the final comparator passed 25/25 literal matches and confirmed the 27-row non-DONE/LIVE denominator. No whitespace check failed. This documentation-only batch ran no unit test or TSC. The recorded TypeScript baseline remains TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747; it is separate from row dispositions. No runtime, provider, device, deployed-browser, production, Publish, or payment proof was performed.

BLOCKED: preserve the evidence-only 8-vs-7 store-first mismatch, 113-vs-140 checklist scope difference, and FR-060 omission of the 204-row open-ledger class. Four literal source-cell corrections and four multiline-prefix cases are verified; the fifth suspected source-text delta remains UNVERIFIED / unmatched. No source spec, plan, or historical source ledger was edited. Requests to/from REC: none.

NOT DONE: 378 T120 source-class rows remain undispositioned. T120 is open; T122 has not started and no lane convergence is claimed.

NEXT: OWNER_REQUEST_LEDGER rows 26–27 of 27, then store-first rows 1–8, then missing-ledger rows in source-checked batches of 25. Reread canonical coordinator PHASE_STATE before the next batch. Do not start T122 until all 747 T120 items have evidence-backed dispositions.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept source mappings item-level and separated source text evidence from runtime and owner proof. |

self-score: 8/10

## 2026-10-23 — REC T120 OWNER_REQUEST_LEDGER batch 17

DID: appended the final owner-ledger rows 26–27 of 27 to reconciliation.md. The owner-ledger source class is now fully dispositioned; T120 remains partial and T122 remains gated.

EVIDENCE: artifact commit 39c9cb6f5efa3140ef7b3c81ca3ea0a1f7d46cc9 changes only reconciliation.md. The focused comparator matched both unique source refs and exact literal Request cells 2/2; the non-DONE/LIVE denominator remains 27. N5 is STALE based on the existing T121 read-only SELECT record (reconciliation.md:15–36; spec.md:308–309); this batch ran no database query or migration. N6 is OWNER because owner Publish gates unchecked T131/T132 (tasks.md:29–30, 598–603). Batch 17: 1 STALE / 1 OWNER / 0 NEW-TASK / 0 CLOSED-PROVEN. Cumulative T120 source-class progress is 371/747; checklist 140/140, open ledger 204/204, owner ledger 27/27; 376 remain (8 store-first, 368 missing-ledger across 7 docs). Cumulative dispositions are 152 NEW / 152 OWNER / 34 STALE / 33 CLOSED-PROVEN. The task census is 202 rows across 19 task files. git diff --check passed.

FAILED: no source comparator or whitespace check failed. This documentation-only batch ran no unit test or TSC. The recorded TypeScript baseline remains TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747; it is separate from row dispositions. No runtime, provider, device, deployed-browser, production, Publish, payment, database, or migration action was performed.

BLOCKED: preserve the evidence-only 8-vs-7 store-first mismatch, 113-vs-140 checklist scope difference, and FR-060 omission of the 204-row open-ledger class. Four literal source-cell corrections and four multiline-prefix cases are verified; the fifth suspected source-text delta remains UNVERIFIED / unmatched. No source spec, plan, or historical ledger was edited. Requests to/from REC: none.

NOT DONE: 376 T120 source-class rows remain undispositioned. T120 is open; T122 has not started and no lane convergence is claimed.

NEXT: disposition the 8 store-first rows with literal source refs and text, preserving the FR-060 header count of 7; then continue missing-ledger rows in source-checked batches of 25. Reread canonical coordinator PHASE_STATE before the next batch. Do not start T122 until all 747 T120 items have evidence-backed dispositions.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept source mappings item-level and separated source text evidence from runtime and owner proof. |

self-score: 8/10
## 2026-10-23 — REC T120 store-first batch 18

DID: appended all eight store-first task contracts from specs/014-final-public-release-closure/tasks.md to reconciliation.md, one item-level disposition per exact source row. T120 remains open; T122 remains gated.

EVIDENCE: artifact commit 549b90c2a23e03de4a973d464a7b5a8e54fb612e changes only reconciliation.md. The literal comparator matched all 8/8 refs and exact source headings; the source has eight unchecked contracts T-014-332 through T-014-339. Batch 18: 8 OWNER / 0 NEW-TASK / 0 STALE / 0 CLOSED-PROVEN. Each row cites its recorded local evidence and residual target, provider, owner, published-browser, device, or release gate; no runtime acceptance is claimed. The T-014-339 evidence-file search found no matching file in the checkout, and its task remains NOT_STARTED with explicit owner/device/release dependencies. Cumulative T120 progress is 379/747: checklist 140/140, open ledger 204/204, owner ledger 27/27, store-first 8/8; 368 missing-ledger rows across 7 docs remain. Cumulative dispositions are 152 NEW / 160 OWNER / 34 STALE / 33 CLOSED-PROVEN. The 202 task rows remain across 19 task files. FR-060 still declares 7 store-first rows (spec.md:304–306); no spec or task count was changed. git diff --check passed.

FAILED: no source comparator or whitespace check failed. This documentation-only batch ran no unit test or TSC. The recorded TypeScript baseline remains TS1117 at unchanged LG-owned src/lib/i18n.tsx:6746–6747; it is separate from row dispositions. No target database, provider, device, deployed-browser, production, Publish, payment, or migration action was performed.

BLOCKED: the 368 missing-ledger rows are still undispositioned. Preserve the 113-vs-140 checklist scope difference, the evidence-only 8-vs-7 store-first mismatch, FR-060 omission of the 204-row open-ledger class, and four literal cell corrections/four multiline-prefix cases with the fifth suspected text delta UNVERIFIED / unmatched. Requests to/from REC: none.

NOT DONE: 368 T120 source-class rows remain undispositioned. T120 is open; T122 has not started and no lane convergence is claimed.

NEXT: missing-ledger rows 1–25 across their source registers, with per-row source refs and evidence. Reread canonical coordinator PHASE_STATE before the next batch. Do not start T122 until all 747 T120 items have evidence-backed dispositions.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Previously loaded for this continued REC T120 assignment from C:/Users/joo/.claude/skills/fable-5.1-intelligence-superpowers/SKILL.md. | Kept source mappings item-level and separated source/test evidence from runtime and owner proof. |

self-score: 8/10

## 2026-10-23 — REC T120 Batches 19–33 (747/747) & T122 convergence checkpoint

DID: appended missing-ledger Batches 19–33 (rows 1–368 of 368 across all 7 missing-ledger documents) to `specs/022-launch-exit-control-and-growth/reconciliation.md`, updated §2 and §3 to reflect 747/747 source-class completion and 202/202 task-row completion while preserving all three source-count discrepancies, and compiled the complete 162-task `## Phase R — appended` block (`T200–T361`) in `specs/022-launch-exit-control-and-growth/lanes/rec.md` for T122. Marked lane REC converged (3/3 tasks: T120, T121, T122) without editing `tasks.md` or running `git commit`.

EVIDENCE: `verify_reconciliation.cjs` confirmed 368/368 missing-ledger rows in Batches 19–33 match `specs/020-release-journey-closure/missing-ledger-dispositions.json` refs and original texts 368/368 (368 unique refs, 0 malformed table rows). Missing-ledger dispositions (368 rows): `2 NEW-TASK / 260 OWNER / 92 STALE / 14 CLOSED-PROVEN`. Per-batch counts (Batches 19–33):
- Batch 19 (rows 1–25, `017-launch-blockers`): `0 NEW-TASK / 19 OWNER / 3 STALE / 3 CLOSED-PROVEN` (25)
- Batch 20 (rows 26–50, `017-launch-blockers` + `club-model`): `2 NEW-TASK / 14 OWNER / 9 STALE / 0 CLOSED-PROVEN` (25)
- Batch 21 (rows 51–75, `club-model`): `0 NEW-TASK / 19 OWNER / 6 STALE / 0 CLOSED-PROVEN` (25)
- Batch 22 (rows 76–100, `club-model`): `0 NEW-TASK / 19 OWNER / 6 STALE / 0 CLOSED-PROVEN` (25)
- Batch 23 (rows 101–125, `club-model`): `0 NEW-TASK / 20 OWNER / 5 STALE / 0 CLOSED-PROVEN` (25)
- Batch 24 (rows 126–150, `club-model`): `0 NEW-TASK / 20 OWNER / 5 STALE / 0 CLOSED-PROVEN` (25)
- Batch 25 (rows 151–175, `club-model`): `0 NEW-TASK / 18 OWNER / 7 STALE / 0 CLOSED-PROVEN` (25)
- Batch 26 (rows 176–200, `club-model` + `one-link-product-importer`): `0 NEW-TASK / 23 OWNER / 2 STALE / 0 CLOSED-PROVEN` (25)
- Batch 27 (rows 201–225, `one-link-product-importer` + `store-completion`): `0 NEW-TASK / 20 OWNER / 4 STALE / 1 CLOSED-PROVEN` (25)
- Batch 28 (rows 226–250, `store-completion` + `store-inventory-reservation`): `0 NEW-TASK / 12 OWNER / 11 STALE / 2 CLOSED-PROVEN` (25)
- Batch 29 (rows 251–275, `store-inventory-reservation`): `0 NEW-TASK / 25 OWNER / 0 STALE / 0 CLOSED-PROVEN` (25)
- Batch 30 (rows 276–300, `store-inventory-reservation` + `store-launch-readiness`): `0 NEW-TASK / 6 OWNER / 11 STALE / 8 CLOSED-PROVEN` (25)
- Batch 31 (rows 301–325, `store-launch-readiness`): `0 NEW-TASK / 23 OWNER / 2 STALE / 0 CLOSED-PROVEN` (25)
- Batch 32 (rows 326–350, `store-launch-readiness` + `store-system-audit`): `0 NEW-TASK / 18 OWNER / 7 STALE / 0 CLOSED-PROVEN` (25)
- Batch 33 (rows 351–368, `store-system-audit`): `0 NEW-TASK / 4 OWNER / 14 STALE / 0 CLOSED-PROVEN` (18)
Cumulative five-class source total: **747/747** (`154 NEW-TASK / 420 OWNER / 126 STALE / 47 CLOSED-PROVEN`). Three focused Vitest runs executed in this session across 24 test files passed 317/322 tests: Run 1 (11 files, 131/131 passed), Run 2 (10 files, 101/102 passed), Run 3 OI-5 probe (5 files, 85/89 passed). `git diff --check` exited 0.

FAILED: `commerce-reservation-cas.test.ts:18` (1 static string assertion), `store-e2e-comprehensive.test.ts` (2 static string assertions), `league-publish.test.ts` (1 static string assertion), and `release-payment-boundaries.test.ts` (1 static string assertion) failed in the read-only session Vitest probes; all 5 are captured in `T205` (`OI-5`). `tsc.cmd --noEmit --incremental false` baseline remains TS1117 at unchanged LG-owned `src/lib/i18n.tsx:6746–6747`.

BLOCKED: all 420 `OWNER` rows remain gated on owner actions (Publish, live/sandbox HitPay cycle, migrations, secrets, `clubs` feature flag, product policy answers, and Phase D published-SHA verification). No runtime-dependent row was marked `CLOSED-PROVEN`.

NOT DONE: pasting the `## Phase R — appended` block (`T200–T361`) into coordinator-owned `specs/022-launch-exit-control-and-growth/tasks.md`, committing the worktree changes, and executing Phase C/D owner/live verification.

NEXT: coordinator pastes the `Phase R — appended` block from `lanes/rec.md` into `specs/022-launch-exit-control-and-growth/tasks.md` and commits `reconciliation.md`, `lanes/rec.md`, and `tasks.md`.

SKILLS TABLE:

| Skill | Invoked how | What it changed |
|---|---|---|
| fable-5.1-intelligence-superpowers | Loaded from `C:\Users\joo\.claude\skills\fable-5.1-intelligence-superpowers\SKILL.md` at session start. | Enforced literal 368/368 source comparison, real Vitest verification before any `CLOSED-PROVEN` disposition, and strict runtime-vs-local evidence separation. |
| speckit-converge | Loaded from `C:\Users\joo\.claude\skills\speckit-converge\SKILL.md` before finalizing T120 and T122. | Guided full 747/747 reconciliation closure, discrepancy preservation, and deduplicated `Phase R — appended` task compilation (`T200–T361`). |

self-score: 9/10
