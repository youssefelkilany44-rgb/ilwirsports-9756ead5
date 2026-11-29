# R135 ? membership readiness and owner annotation (29 November 2026 MYT)

R135-01 is the 26th distinct owner annotation. Preserve R115/R119/R120's 25 IDs and QA-006, no duplicate numbering. Scope: all three paid tiers, monthly/yearly and every advertised benefit. Owner evidence: /membership Pro card "Checkout is paused". Full Spec038 795-ID ledger preserved.

## Verified before implementation
- R133 public runtime exact digest 7f2c14faa2b1c57799b639e40a46ec6f7ed0c0428021bcd86bb02f99737231bf / 2649 files.
- Current database Sandbox, HitPay enabled/configured, membership domain HitPay rule enabled. Runtime authority only lists store (R105 intentional isolation); no membership checkout is allowed. Paid tiers active, canonical prices plus RM12/RM120, pro RM29/RM290, elite RM59/RM590; all provider plan IDs unset and ad-hoc recurring path present.
- All seven membership V2 billing RPCs and both V2 receipt/operation tables absent from target. Main code expects them. Existing review-only R34 authority candidate is blob 82e694588ae182a2eaeacda3b0f6036cd71654a0. Compared with R76 native rehearsal blob fae40f04ae1d7125825973c341b2f5e545dfcbf1: only explicit sandbox_exec receipt-table ACL hardening added.
- Exact R34 DDL rehearsed inside explicit transaction against target with 3s lock timeout and 25s per-statement timeout, service ACL and empty new table checks; ROLLBACK returned success. Independent readback confirms V2 objects still absent, tier helper preimage unchanged, Store-only acceptance and Sandbox unchanged. This is structural proof only, not provider acceptance or permission to persist broad candidate.
- Nine active historical provider ledger bindings; four exact completed Sandbox bindings. Eight active Sandbox membership rows. Do not infer initial charge receipts, close legacy subscriptions or grant entitlements from plan status alone.
- Existing source explicitly marks 12 perks unbuilt: leagues.coachTools, host.featured, host.spotlight7d, host.proTools, host.topOfSessions, host.topOfHome, clubs.featured, missions.membersOnly, voices.all, themes.custom, support.priority, vip. Keep truthful Coming soon labels until genuine server-side + UI acceptance.
## This narrow source change
Distinguish checking, explicit pause and unavailable authority; preserve Current plan label for verified owned tiers; label other avatar cards Preview, offer actual status refetch, no pretend secure checkout while authority unverified. Retain original payment and recovery guards; no provider calls, database writes, live switch or benefit policy changes.

## Next executable work
1. Promote R34 membership authority only after current catalog and native fixture verification, review all historical bindings/receipt migration and scheduled callers; preserve historical billing records and no dual writer.
2. Design actor-scoped Sandbox acceptance with designated ordinary test accounts, no Live activation; prove no Sandbox entitlement leaks into Live and no real stock, messaging or revenue side effects.
3. Six tier/cycle recurring-provider journeys: signed exact charge, setup-only no grant, duplicate/late/failed events, renewal, cancellation, paid access through expiry. Every claimed perk gets authoritative positive/negative proof; implement remaining 12 by explicit source requirements, not removing badges.
4. Re-run guest/free Store, realtime, rewards, emails and other 25 annotations on exact published fingerprint. No false completion.

WorkBuddy backend, security, payment and browser specialist instructions applied as review workflows, not separate agent processes. Official HitPay Sandbox guidance notes separate credentials/endpoints and test-vs-live method differences.
