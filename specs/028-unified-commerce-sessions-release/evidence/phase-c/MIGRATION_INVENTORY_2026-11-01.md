# Migration inventory — 2026-11-01 MYT

Read-only inventory by GPT-6.1 Sol high for October 26–November 1 MYT, against Lovable project `30f83fcd-12f5-4c50-9ee3-df47d5332543` and integration commit `a47a21388`. Check live state and source again before any action. This counts **38 SQL artifacts**: 32 date-named Supabase migrations in the integration tree, 3 bot Drizzle files added in the window, and 3 additional worker migrations. Artifact counts include corresponding Drizzle/mirror representations and are not counts of distinct effects.

Eighteen production tracking versions/names match 18 of the 32 integration migrations. A tracking match is not, by itself, complete semantic equivalence. Recorded: `20261026090000`, `20261026090100`, `20261026110000`, `20261026130000`, `20261026130100`, `20261026130200`, `20261026130300`, `20261026140000`, `20261026140100`, `20261026140150`, `20261026140200`, `20261026140300`, `20261026150000`, `20261026160000`, `20261028090000`, `20261028090100`, `20261028100000`, `20261031000000`. The WhatsApp consent/log migration `20261028100000` was applied during this continuation and independently read back; **do not reapply**.

The other 14 integration versions lacked tracking at the observation. Except for the waitlist row, the descriptions are missing-object sentinels rather than complete definition reviews:

| Version | Migration | Observed live disposition |
|---|---|---|
| 20261026170000 | guest_review_claim | Claim function/hash absent; known attended-eligibility defect blocks verbatim apply. |
| 20261028110000 | session_include_host_seat | RPC absent. |
| 20261028120000 | session_series | RPC, series column and index absent. |
| 20261028130000 | waitlist_promotion_prompt | Full function bodies, privileges, column and trigger already equivalent; do not rerun DDL. Tracking reconciliation needs fresh verification. |
| 20261029120000 | marketing_email_delivery_idempotency | Index absent; reviewed and rollback-rehearsed, actual apply did not start as of 23:26:31Z. |
| 20261030100000 | product_parcels | Parcel columns absent. |
| 20261101090000 | payment_rail_effective_availability | Readiness columns absent. |
| 20261101091000 | order_production_lock | Lock columns/RPC absent. |
| 20261101092000 | realtime_session_lineup_spots | Publication membership absent; replica identity default. |
| 20261101093000 | rail_scoping_and_product_rails | Product rail column and QR-history table absent. |
| 20261101094000 | product_license_codes | License-code table/RPCs absent. |
| 20261101095500 | payment_provider_whatsapp | Enum lacks `whatsapp`; commit this enum addition separately before using the new value. |
| 20261101100000 | atomic_competition_fulfilment | Fulfilment RPC absent. |
| 20261101101000 | whatsapp_order_claim | Claim RPC absent. |

Drizzle `0001_session_lineup_service_role_grants` maps to tracked mirror `20261028090000`; `0002_waitlist_promotion_prompt` maps to untracked but equivalent live version `20261028130000`; `0003_league_standings_snapshot_admin_read` has a matching live admin-only SELECT policy but no corresponding dated Supabase mirror found. Create any required mirror and reconcile tracking only after a fresh source/live comparison, following repository rules.

The worker migration `20261101102000_store_duitnow_qr_atomic.sql` needs the still-absent QR-history table. The partial league fixture migration `20261101103000` remains blocked by review of possible global privilege expansion. The tier claim migration `20261101104000` replaces an existing RPC; its complete live-body comparison and separate-session concurrency proof remain unverified. Worker files may have changed after this inventory; hash the exact current source before any application.

For email migration `20261029120000`, Sol verified SHA256 `a4e80b6a159db3c092b83d5277ae57b1ab2b1b4af319d773b8d6c06191b6ee8e`, caller `23505` handling, table/column/constraint/grant compatibility, empty ledger, absence of duplicates, and tracking schema. An 8-second-timeout transaction created and validated the unique index then rolled back. Independent readback at 2026-10-31T23:26:31.773121Z found index and tracking absent, ledger still empty, and Q16=2. **No email application had started at that checkpoint.** Recheck for a later recorded outcome before attempting any apply.

One subsequent bounded recheck at 2026-10-31T23:27:58Z still found Q16=2; project, source hash, absent index/tracking and empty ledger matched. No email application started. Recheck Q16 and source/identity immediately before a later apply.

Continuation on 2026-11-01: Lovable project and latest source were rechecked. Sol confirmed source hash, absence, compatibility and Q16=0, then rehearsed the exact email index and tracking insert in a rolled-back transaction with lock timeout and validity/source assertions; independent readback proved the index and tracking remained absent and ledger empty. At 11:58:07Z Q16 had risen to 1, so no apply transaction was started. A fresh subsequent check and any actual apply outcome must be recorded separately.

**Subsequent LIVE_DB_PROVEN:** After Q16 cleared, the owner-authorized `20261029120000_marketing_email_delivery_idempotency.sql` and tracking insert committed in one guarded transaction at 2026-11-01T12:04:08Z. Independent coordinator readback at 12:04:47Z confirmed the unique index is valid and ready on `(campaign_id, user_id)` for statuses queued/sent/suppressed, its comment exists, one version/name tracking row contains one exact source statement with SHA256 `a4e80b6a159db3c092b83d5277ae57b1ab2b1b4af319d773b8d6c06191b6ee8e`, and the delivery ledger remains empty. Q16 was 2 after commit. **Never reapply this migration.** No emails were sent.

**Subsequent waitlist tracking LIVE_DB_PROVEN:** `20261028130000_waitlist_promotion_prompt` was rechecked against existing live function bodies/ACLs/column/trigger; no DDL was rerun. One earlier tracking-only commit request returned `INVALID_ARGUMENT`; independent readback proved no tracking row. A later shorter guarded tracking-only insert committed at 2026-11-01T13:00:41Z. Coordinator readback at 13:01:22Z confirmed one tracking row, one statement, SHA256 `78f962ca41347ea6d00b983dc1096d0b06616c95d67c8e57a0e549b4504540e4`, Q16=0. No waitlist notification or promotion was invoked. **Do not reconcile or reapply again.** Existing waitlist lifecycle concerns remain separately open.

Parcel migration `20261030100000` had a production rollback rehearsal at 2026-11-01T13:08:37Z with the verified transaction envelope removed, 8s timeout, guard against replacing existing named constraints, and assertions for all eight nullable/no-default columns, both checks, row counts and unchanged privileges/RLS. Independent readback at 13:09:17Z found the columns, constraints and tracking row absent but Q16=2; **no apply transaction had started at that checkpoint**. Exporter repair `1c1f2678a` passed 57/57 focused integration tests; final TypeScript and fresh lock/source/dependency preflight remain necessary before applying. Recheck for any later recorded outcome before attempting.

**Subsequent parcel LIVE_DB_PROVEN:** after Q16 cleared, the transformed body plus exact original-source tracking row committed once at 2026-11-01T13:14:07Z, with the notification delivered on commit. Independent coordinator readback at 13:14:54Z confirmed eight nullable integer columns without defaults, both validated checks, 22 products/54 variants, no populated product parcel values, and one tracking row with SHA256 `828e91c38bc8d39c6e5929569ce9c13bb3553499a9384065508d949c58af94f3`. Sol separately verified no variant parcel values and unchanged grants, RLS, policies and 21 previous constraints. Q16=2. **Never reapply.**

**Subsequent provider enum LIVE_DB_PROVEN:** `20261101095500_payment_provider_whatsapp.sql` was rehearsed and rolled back at 13:18:42Z; after a fresh Q16=0 and source/dependency preflight, it and its exact-source tracking row committed at 2026-11-01T13:22:54Z, separately from migrations that use the new value. Sol readback at 13:23:08Z verified five labels, unchanged enum owner/ACL, unchanged payment count and matching tracking SHA256 `a09dbf5555a282693eed8bb66b8fbd591ea9d3af4786aa18f4b7ff2a0ba707ab`. Root independently verified labels `{stripe,hitpay,manual,duitnow,whatsapp}` and exactly one `payment_provider_whatsapp` tracking row; Q16 was 2 at that readback. No claim or payment was invoked. **Never reapply.**

**Fresh version-only recount:** root enumerated the current integration tree's 32 date-named Supabase migration files for 2026-10-26 through 2026-11-01 and compared their distinct versions to the live tracking table: 22 tracked, 10 untracked. Untracked versions are `20261026170000`, `20261028110000`, `20261028120000`, `20261101090000`, `20261101091000`, `20261101092000`, `20261101093000`, `20261101094000`, `20261101100000`, `20261101101000`. This is version presence only, not definition equivalence, and excludes worker-only and Drizzle artifacts. Do not infer any untracked migration is safe to apply.

Owner authorized SQL without typed phrases; retain fresh Q16=0, dependency and exact-source preflight, safe rollback rehearsal, eight-second lock timeout, atomic tracking, and independent readback. Never wrap a file containing its own `COMMIT` verbatim inside an outer rollback. Avoid terminating existing sessions, reapplying equivalent DDL, or treating local PGlite as separate-session/production proof.
