# Execution ledger · 032

- [x] T032-01 [P1] [faith] Add pure date-relative prayer selector — `src/lib/prayer-next.ts`; test `src/test/032-session-prayer-context.test.ts`; preserve RSVP and RLS.
- [x] T032-02 [P1] [faith] Return session-aware display context with end time — `src/lib/rsvp.functions.ts`; test `src/test/031-session-detail-repair.test.tsx`; never invent canonical times.
- [x] T032-03 [P1] [faith-ui] Replace “Next prayer” with session-relative context in hero/panel — `SessionQuickStrip.tsx`; test 031 and 030; preserve Google directions.
- [x] T032-04 [P2] [motion] Bilingual reflections and calm attention cue — `RotatingSessionDua.tsx`, `MatchdayInfo.tsx`, CSS; test 032 reflections; no scriptural attribution.
- [x] T032-05 [P0] [map] OSM-first readable map and tile failover + markers — `tile-provider.ts`, `PremiumSessionMap.tsx`, `VenueLiveMapCard.tsx`, CSS; tests 026,031,batch-d; preserve attributions, keys and fallback.
- [x] T032-06 [P1] [mosque] nwr/building tagged named mosques, saved data and online bounded retries — `nearest-mosque.functions.ts`, `PremiumSessionMap.tsx`; tests nearest-mosque-honesty; never fabricate records.
- [ ] T032-07 [P0] [review] Full gates and auth/session contract, diff review, protected GitHub push; tests as listed in QA.
- [ ] T032-08 [P1] [live-qa] Lovable builds/publishes (no agent prompts), mobile 375px, live SHA and actual marker/network verification.
