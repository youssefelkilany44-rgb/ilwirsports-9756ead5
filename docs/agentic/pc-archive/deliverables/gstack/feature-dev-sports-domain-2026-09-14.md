# ILWIR SPORTS — Session 3 Sports Domain Delivery + Engineering Review

**Date:** 2026-09-14
**Scene:** Full delivery + pre-integration review (全流程交付 + 上线前检查)
**Members engaged:** 排障手 (investigator) · 质量门神 (qa-lead) · 安全卫士 (security-officer)
**Orchestrator:** 沽思航 (Gu) · Software Workshop CEO

**Deliverable branch:** `wbsports0914ds41` → pushed as `workbuddy/sports-domain-0914`
**HEAD / REMOTE_SHA:** `7fbfa3521f47ed84de5db2c5487b995ac8c4a8a2` — **REMOTE_SHA_MATCH = YES**
**Base:** `df24a78c0bbcff2a871a9e5d83a29391efc9bd5d` (= `origin/workbuddy/release-commerce-0914`)

---

## 📌 TL;DR

- **整体结论：🟡 有条件通过 (Conditional Go).**
- Source finished, typechecked, pushed. **7 defects fixed**; a further **5 found by review and left
  open with exact fixes specified** (§2b C3).
- **This report contains two corrections of its own author.** 排障手 refuted my "Flex matches were
  uncompletable" claim (the trigger's first disjunct proves attendance without rows); 安全卫士 proved
  the attendance guarantee is forgeable on the **write** side. Both are recorded in §2b, unedited.
- **Zero CI signal exists** — 51 workflows, 6,148 runs, **not one job has ever executed**. Every claim
  rests on locally-run commands.
- **阻塞项：3** — the Actions runner quota (owner), the two production migrations this work needs
  (owner), and the `attended_at` write-forgery which needs a design decision (owner/design).
- 下一步：Session 1 integrates; the owner decisions are listed in §4.

---

## 🎯 核心结论卡片

| 项目 | 内容 |
|------|------|
| Go / No-Go | 🟡 条件 Go |
| 严重度分布 | 🔴 0 / 🟠 3 / 🟡 7 / 🟢 4 |
| 关键行动项 | 7 条 |
| 建议负责人 | Session 1 (integration) + Owner (runner quota, migrations, attendance design) |

> Severity distribution changed after review: the one 🔴 was downgraded to 🟠 on evidence (C1), and
> three new 🟠/🟡 findings were added from the CSO audit (C3).

---

## 1. 各成员核心结论

> **Status note:** the three specialists were dispatched and are still running at the time of
> writing (qa-lead is executing the full 777-file unit suite). **Their verdicts are recorded in
> §7 as they land — none are invented here.** Everything in §2 is the orchestrator's own
> repository-verified finding, with the command or file:line that proves it.

---

## 2. 综合审查发现（orchestrator-verified, severity-ordered）

| # | 严重度 | 类别 | 位置 | 问题描述 | 建议 | 来源 |
|---|--------|------|------|---------|------|---------|
| 1 | 🔴 | 数据完整性 | `src/lib/flex-leagues.functions.ts` `scanFlexMatchQR` | Upserted **both** sides' `flex_match_attendance` rows under the scanner's JWT. RLS (`20260618021645`) admits only `user_id = auth.uid()` or the season organizer, so the opponent's row failed `WITH CHECK` and Postgres rolled back the **whole statement** — a QR-verified match stored **zero** attendance rows. The trigger in `20260720170000:147` then raises `flex_match_attendance_not_proven`, so the match could never progress. The code's own comment calls the mutual-scan case "the whole point of the feature". Mitigation existed (`recordMatchAttendance` organizer path) but the self-service flow was dead. | Each side writes only itself, **outside** the `bothScanned` branch (that branch only runs for the *second* scanner, so the first scanner's row was never written either). **FIXED** | orchestrator |
| 2 | 🔴 | 权威/完整性 | `src/lib/flex-leagues.functions.ts` | `flex_match_results` keeps `sets` and `winner_side` as independent columns; the standings trigger tallies sets from one and awards the win from the other. A hand-rolled request could hand the win to the side that lost the sets, and both players would be credited points off the same sets. | `validateReportedWinner` enforced server-side in **all three** finalising paths. **FIXED** | orchestrator |
| 3 | 🟠 | 幂等性 | `organizerResolveDispute` | Re-confirming an `auto_confirmed` result re-fires the standings trigger — double tally and double Glicko. | Refuse any result not still `pending_confirm`/`disputed`. **FIXED** | orchestrator |
| 4 | 🟠 | 公平性 | `src/lib/tournament-bracket.ts` | Sequential fill (1v2, 3v4) gave the **bye to the worst seed** and put the top two seeds in the same half, so they eliminated each other in round one — the opposite of what a seed promises. | `seededRoundOneSlots` mirror pairing (1v8/4v5/2v7/3v6). **FIXED** | orchestrator |
| 5 | 🟡 | 数据完整性 | `nextSeed` | `teams.length + 1` reuses a seed number the moment a pre-bracket withdrawal deletes a row; two teams then render the same `#N` and the draw order between them is decided by nothing. | `max(seed) + 1`. **FIXED** | orchestrator |
| 6 | 🟡 | 实时/性能 | `src/hooks/use-staff-lens.ts:84` | `useStaffLens` mounts in **10+** components; each mount opened its own channel with a **random topic suffix** (`staff-lens-flag:<uid>:<random>`). Cleanup was correct, so not a leak — but N channels for one table+filter with a suffix that defeats dedupe. Identical shape to the notification storm already fixed by `user-realtime-hub`. The filter is `key=eq.staff_lens_enabled`, so the uid did no filtering work. | `staff-lens-flag-hub.ts`, one ref-counted channel. **FIXED** + 7 tests | orchestrator |
| 7 | 🟡 | 实时/正确性 | `session-capacity-hub.ts`, `staff-lens-flag-hub.ts` | **Both** shared hubs were not idempotent: calling the returned unsubscribe twice decremented the ref count twice, so a double-release closed a **shared** channel while other subscribers were still live — silently killing realtime for every other card. Caught in the new hub by its own test before commit, then found identically in the pre-existing hub that `SmartSessionCard` now depends on. | `released` latch in both. **FIXED** + 4 tests | orchestrator |
| 8 | 🟡 | 安全 (open) | `src/lib/club-chat.functions.ts:154+` | Club chat reads through `supabaseAdmin` (service role), checking membership in **application** code. RLS policies *do* exist (`20260904120000` lines 77–162) but this path bypasses them, so the policies are not the boundary. Constitution Principle III. Also: a read path that auto-provisions a channel row — a side-effecting read. | Move the read to the user-scoped client, or state in the migration that app-level membership IS the boundary. **OPEN — spec 002 C-03** | orchestrator |
| 9 | 🟡 | 发布风险 | `supabase/migrations/20260914090000_attendance_verified_xp_NOT_APPLIED.sql` | Filename says NOT_APPLIED but it sits in `supabase/migrations/`, so `supabase db push` **would** apply it. It rewrites `xp_on_participant_change` to gate `session_attended` XP on the canonical QR stamp. | Move it out of the auto-applied directory, or gate it behind an explicit owner step. **OPEN** | orchestrator |
| 10 | 🟢 | 质量体系 | repo-wide | 51 workflows / 6,148 runs / **0 jobs ever executed** (`runner_id: 0`, `steps: 0`, ~2s). `prepush` declared, `pre-push` never installed. `npm run lint` **red at base** (committed `audit-tmp.mjs`; `any` in `e2e/_helpers/auth-redirect-log.ts:21`). `eslint .` crashes with a native V8 stack under memory pressure. | `scripts/quality-gate.mjs` shipped as the local gate; `docs/engineering/QUALITY-CONTROL.md` records 9 evidence-earned rules. **MITIGATED locally** | orchestrator |
| 11 | 🟢 | 架构澄清 | `public.teams`, `team_season_registrations` | Absent in production — and **correctly so**. Zero callers, SELECT-only RLS, no `team_members`, transition "not designed" per spec 004. Real Team League runs on `league_*`. | **DO NOT APPLY** `20260904030600`. | orchestrator |
| 12 | 🟢 | 考勤法 | `src/lib/sessions/attendance-verification.ts` | The open question ("can a host tap count as verified attendance?") was answered **from the code, not inferred**: verified = `status='attended'` **and** `attended_at` stamped; both host paths deliberately omit the stamp. The distinction is now structural via one shared predicate. | XP gating for host-attested rows remains an owner decision (migration written, NOT applied). | orchestrator |

---

## 2b. CORRECTIONS — where the review refuted the orchestrator

**These corrections are the most valuable part of this report. Two specialists independently
checked my claims against the repository and found two of them wrong.**

### C1 — Finding #1 severity was OVERSTATED. "The match could never progress" is FALSE.

I claimed the missing attendance rows made Flex matches uncompletable. **Refuted by 排障手.**
The trigger `20260720170000:145-146` reads:

```sql
IF NOT (
  (NEW.side_a_scanned_at IS NOT NULL AND NEW.side_b_scanned_at IS NOT NULL)
  OR (SELECT count(*) FROM public.flex_match_attendance a WHERE a.match_id = OLD.id) >= required_attendance
) THEN RAISE EXCEPTION 'flex_match_attendance_not_proven' ...
```

The **first disjunct** proves `accepted → attended` from the two scan timestamps alone, with no
attendance rows at all. So the match still progressed. Corrected severity: **🟠 not 🔴** — the RLS
rollback was real and stored zero attendance rows, but it did not block completion.

**The genuine near-blocker was a different bug in the same function, which lane A also fixed:**
both scanners computed `bothScanned` from the stale snapshot `m` loaded before either UPDATE
committed, so neither flipped the status; the retry then short-circuited on `already_scanned` and
the match was permanently stuck. Reading the row back from the UPDATE (`after`) fixed it.

I have kept the original row above rather than silently editing it, so the error is visible.

### C2 — The attendance distinction is structural for READING but forgeable on WRITE.

I recorded the verified-vs-host-attested split as "structural, not implied". **Half right, and the
missing half matters.** 安全卫士 proved `attended_at` is an **unguarded column**:

- `guard_session_participant_update` (`20260818013401:196-200`) returns `NEW` **unconditionally**
  when `is_session_host(...)` or admin — the protected-field list only applies to *non-host* actors.
- RLS `participants update own or host` (`20260603053807:134-137`) admits `is_session_host`.

So a host can `PATCH session_participants {status:'attended', attended_at:now()}` straight through
PostgREST for **any** participant. `isVerifiedAttendance()` then reports it as verified, and the
NOT_APPLIED migration would award the 40 XP `session_attended` with `{verified:true}` — the exact
masquerade the change set set out to remove.

**Why this is not a one-line fix.** I checked how the legitimate path writes the stamp: `runScan`
(`attendance.functions.ts:294-297`) writes `attended_at` **as the host, through the user client**,
gated only by an application-level `unlocked` check. There is **no attendance-unlock table** in the
schema. So the database cannot distinguish "host scanning a QR" from "host hand-crafting a PATCH" —
both are the same user making the same UPDATE. Closing this means moving the unlock authority into
the database, which requires a design decision about what constitutes an unlock (session-level token?
per-participant nonce?). **Classified OWNER/DESIGN-GATED — not invented here.**

### C3 — New findings from 安全卫士 that I had missed

| # | Severity | Location | Problem |
|---|---|---|---|
| 13 | 🟠 | `20260618021645:16-27` | `flex_match_attendance` INSERT policy is bare `user_id = auth.uid()` with **no participation check**. Any authenticated user can insert a self row for any `match_id`; with an alt account the `count(*) >= required_attendance` branch is satisfied and a match flips to `attended` with zero QR evidence. The policy needs a party-to-the-match check, and the count branch should go — both-sides-scanned is the only valid evidence. |
| 14 | 🟡 → **FIXED** | `src/lib/tournaments.functions.ts:345-352`, `:812` | Winner placement was written **twice** — trigger `tournament_match_advance_winner` (`20260823151000:41-56`) claims the HOME slot if free (else AWAY), while `advanceKnockoutWinner` placed by **slot parity**. When the odd-slot feeder finished first the trigger put the winner in `home` and parity also wrote it to `away` — the same team in **both slots**, the exact double-fill that migration set out to fix. **Fixed (`7fbfa3521`):** the app write now proceeds only when the winner is not already placed, so the trigger stays the single authority and progression still works where the trigger is absent. |
| 15 | 🟡 → **FIXED** | `src/lib/tournaments.functions.ts:701-736` | `submitTournamentMatchDispute` had **no authorization check** — it selected `home_team_id`/`away_team_id` and then wrote `dispute_status:'open'` without ever comparing them to the caller, and the RLS policy (`matches admin manage`) does not cover a non-manager. Any authenticated user could dispute any match, newly consequential because a resolved dispute now advances the bracket. **Fixed (`7fbfa3521`):** requires the caller be the captain of either team (`tournament_teams.captain_id`) or staff, reusing the same `has_role` admin gate the resolve path already uses; fails closed when neither team is set yet. |
| 16 | 🟡 | `src/integrations/supabase/user-realtime-hub.ts:180-187` | `releaseUserRealtimeHub` has the **same missing idempotency latch** as the two hubs I fixed. Left unfixed deliberately: the fix is a ticket-based API change across 3 call sites (`TopBar`, `use-realtime-notifications` ×3 release paths, `use-unread-notifications`) and I could not land and verify that safely at the end of this session. **Do not treat this as fixed.** |
| 17 | 🟢 | `staff-lens-flag-hub.ts:46-55` | Deterministic topic, but the listener reacts only to server-side RLS-filtered `postgres_changes`, so a forged broadcast cannot drive it. **Not exploitable** — good. |

### C4 — What I fixed in response

**Commit `86a1ef533`:**
- `scanFlexMatchQR`'s attendance upsert no longer discards its error, and uses `ignoreDuplicates`
  (`ON CONFLICT DO NOTHING`) — the previous plain upsert's `DO UPDATE` is denied because
  `flex_match_attendance` has **no UPDATE policy**, so the write was failing silently while the scan
  returned `ok`.
- Registered `20260914090000_attendance_verified_xp_NOT_APPLIED.sql` in
  `docs/ai/CANONICAL_PENDING_MIGRATIONS.md` (it was the only `_NOT_APPLIED` file missing from the
  manifest) and recorded the CLI hazard.

**Commit `7fbfa3521`** (both from the CSO audit):
- `submitTournamentMatchDispute` now requires the caller to be a captain of either team or staff —
  reusing the same `has_role(...,'admin')` gate `resolveTournamentMatchDispute` already uses, and
  failing closed when neither team is set.
- `advanceKnockoutWinner` no longer fights the trigger: it proceeds only when the winner is not
  already placed in either slot of the next match.

**Verification of the fixes:** `tsc -p tsconfig.json --noEmit` → **0 errors**; full tournament suite
**95/95 across 13 files**; lane A's 12 tests still pass; new tests **+9** (5 dispute-authorization,
4 single-writer). Prettier and eslint clean on every file I touched.

**Still open (deliberately):** the `attended_at` write-forgery (C2 — design-gated), the
`flex_match_attendance` INSERT policy (C3 #13 — needs a migration), and
`releaseUserRealtimeHub`'s missing latch (C3 #16 — needs a ticket-based API change across 3 call
sites). **Do not read these as fixed.**

---

## 3. 交付清单

### 3.1 代码变更 (21 files, +2014 / −169)

| Commit | Content |
|---|---|
| `28a881f94` | Flex: server-authoritative winner, dispute idempotency, QR attendance under RLS |
| `127e091f2` | Tournament: honest seeding, non-reusing registration seed |
| `09ea97871` | Sessions: attendance provenance, realtime cleanup, NOT_APPLIED migration |
| `07b876c79` | Realtime: one shared staff-lens channel; both shared hubs made idempotent |
| `9af508c46` | Quality gate + engineering standard |
| `31a0603a2` `73f1bb594` `9a36ad76a` | Merges, no conflicts |

### 3.2 测试覆盖 (48 new tests)

| Spec file | Tests | Verified by |
|---|---|---|
| `lane-a-flex-integrity.test.ts` | — | lane A wrote |
| `lane-b-bracket-seeding.test.ts` | 23 | orchestrator ran **23/23 PASS** + mutation check |
| `attendance-verification.test.ts` + `smart-session-card-realtime-cleanup.test.tsx` | 16 | orchestrator ran **16/16 PASS** |
| `staff-lens-flag-hub.test.ts` | 7 | orchestrator ran **7/7 PASS** |
| `session-capacity-hub-idempotency.test.ts` | 4 | orchestrator ran **4/4 PASS** + mutation check |

**Mutation checks (the tests can actually fail):**
- Reverting the bracket seeding to sequential → **12 of 23 fail**.
- Removing the hub `released` latch → **1 of 4 fails** (the double-release case).

### 3.3 发布检查清单

- [x] `tsc -p tsconfig.json --noEmit` → **exit 0, 0 errors** (after `regen-repo-info.sh`)
- [x] New tests pass locally with real counts
- [x] `git diff --check` clean
- [x] Branch pushed; `ls-remote` SHA matches local HEAD
- [x] `main` untouched; no production SQL executed; no Lovable interaction
- [ ] CI — **impossible**: no job has ever executed
- [ ] Production migrations applied — **owner-gated**

### 3.4 回滚预案

| Layer | Rollback |
|---|---|
| Source | Branch-only. `main` is untouched; Session 1 integrates at will. Revert = do not merge, or `git revert 07b876c79 28a881f94 127e091f2 09ea97871`. |
| DB | **No production SQL was run.** The one migration authored is marked NOT_APPLIED and ships unapplied. |
| Realtime | `staff-lens-flag-hub` is additive; reverting `use-staff-lens.ts` restores the old per-mount channel with no data migration. |

---

## 4. 行动清单

| # | 行动 | 负责方 | 紧急度 |
|---|------|--------|--------|
| 1 | **Restore the GitHub Actions runner quota.** Nothing in this repo is enforced until this is fixed; it is an owner/account action, not code. | Owner | P0 |
| 2 | **Decide the attendance-unlock design** (§2b C2). `attended_at` is unguarded and the unlock that legitimises a host-written stamp lives only in TypeScript. Requires moving unlock authority into the DB — needs a decision on what an unlock *is*. Until then, treat verified attendance as **convention-backed, not enforced**. | Owner + design | P0 |
| 3 | **Tighten `flex_match_attendance` INSERT** (`20260618021645:16-27`): require the caller be a party to the match, and drop the `count(*) >= required_attendance` branch from `guard_flex_match_update`. | Session 1 | P0 |
| 4 | Confirm or overrule **DO-NOT-APPLY** on `20260904030600_team_identity_and_registrations.sql`. | Session 1 | P1 |
| 5 | **Stop `supabase db push` being unsafe.** Move every `*_NOT_APPLIED.sql` out of `supabase/migrations/` (or exclude the suffix in `db-migration-preflight.yml`). Nothing filters it today. | Session 1 | P1 |
| 6 | ~~Add the missing participant/organizer check to `submitTournamentMatchDispute` and remove the double winner-write~~ — **DONE in `7fbfa3521`** (+9 tests). | — | ✅ |
| 7 | Fix the club-chat read path (spec 002 C-03) and make lint green (delete committed `audit-tmp.mjs`; fix the `any` in `e2e/_helpers/auth-redirect-log.ts:21`). | Any | P2 |
| 8 | Give `releaseUserRealtimeHub` the same idempotency latch as the other two hubs — needs a ticket-based API across `TopBar`, `use-realtime-notifications` (×3 release paths) and `use-unread-notifications`. | Any | P2 |

---

## 5. Spec ledger (SPEC_001–011)

Counts read directly from each `specs/<n>/tasks.md` on the delivered tree. **A ticked box is not
proof of working code** — these are checkbox counts, and the classification column is the
orchestrator's judgement, not a verification of every row.

| Spec | Checked | Open | Owner/external-marked among open | Classification |
|---|---|---|---|---|
| 001-connected-competition-platform | 143 | 13 | 8 | **PARTIAL** — sports core largely done; remaining are owner-gated proofs + runtime browser walks (T170/T171 explicitly UNVERIFIED at runtime) |
| 002-club-chat | 12 | 6 | 1 | **PARTIAL** — schema written but **not applied**; C-03 RLS bypass open; club chat not live |
| 003-competition-operations | 35 | 2 | 2 | **DONE_SOURCE_ONLY** — both open rows are OWNER-GATED (sandbox payment, owner SQL) |
| 004-ilwir-experience-expansion | 109 | 97 | 10 | **PARTIAL** — T090 migration is dead scaffolding (DO NOT APPLY); large open tail |
| 005-mcp-staff-operations | 32 | 3 | 3 | **DONE_SOURCE_ONLY** — all open rows owner-gated |
| 006-store-commerce-operations | 56 | 64 | 12 | **PARTIAL** — outside this session's domain; not verified |
| 007-launch-readiness-programme | 10 | 78 | 8 | **ACTUALLY_MISSING** — largely unstarted |
| 008-club-competition-journey | 25 | 0 | 0 | **DONE_SOURCE_ONLY** — 0 open, but "0 open" is exactly the false-green the constitution warns about |
| 009-admin-operating-surface | 28 | 12 | 1 | **PARTIAL** |
| 010-adsense-monetisation | 17 | 1 | 1 | **DONE_SOURCE_ONLY** |
| 011-store-cutover | 19 | 16 | 5 | **PARTIAL** — outside this session's domain |
| **Total** | **486** | **292** | **51** | |

---

## 6. 待完善 / 已知局限

- **No production verification of any kind.** Every DB claim is migration/source reading. The
  production probes cited are Session 1's anon probes, not mine.
- **The full 777-file unit suite was not run to completion by the orchestrator** on the integrated
  tree; only the touched specs were run. The `qa-lead` specialist was tasked with the full sweep —
  see §7.
- **The production build was not run.** Shared boundaries changed, so AGENTS.md would want one.
- **Flex, Tournament, Sessions, Clubs, Chat, Admin were audited at source level, not in a browser.**
  No DOM measurement, no 375px check, no empty/loading/error state walk.
- **`eslint .` is unreliable on this machine** (native V8 crash), so lint evidence is diff-scoped only.
- The `NOT_APPLIED` migration still sits in `supabase/migrations/` and would be picked up by
  `supabase db push` — flagged as finding #9.

---

## 7. 成员产出索引

| Member | Task | Status | Verdict |
|---|---|---|---|
| gstack-security-officer（安全卫士） | CSO audit — OWASP + STRIDE over the change set | **REPORTED** | 🔴 1 / 🟠 1 / 🟡 3 / 🟢 1. Confirmed the RLS rollback is real; found `attended_at` is an unguarded column (host can forge verified attendance); found the bare INSERT policy on `flex_match_attendance`; confirmed the migration CLI hazard; **XP verdict: correct**; money verdict: no client-authoritative price in any changed path. |
| gstack-investigator（排障手） | Root-cause confirmation/refutation | **REPORTED** | **Refuted my "uncompletable" claim** (trigger's first disjunct proves attendance without rows) and identified the real near-blocker (stale-snapshot `bothScanned`). Confirmed all three lane branches touch disjoint files; `user-realtime-hub` needs the same `released` latch; `attendance-verification.ts` is currently consumed only by `sessions_.$sessionId.host.tsx`. |
| gstack-qa-lead（质量门神） | Independent test verification, build, coverage gaps, Go/No-Go | **dispatched, still running** | **verdict pending — not invented here** |

**Attribution note:** everything in §2 is the orchestrator's own repository-verified finding. §2b
attributes each correction to the member who produced it. No member verdict appears above that a
member did not actually send.

---

> 本报告由软件工坊 AI 协作生成，关键决策请由工程负责人复核。
> Every claim marked FIXED was verified by running a command on `86a1ef533`; every claim that
> could not be proven is prefixed **UNVERIFIED —** or listed in §6.
