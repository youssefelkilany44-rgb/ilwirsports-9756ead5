# Spec036 R80 — live Split-Halves Phase D truth and repeat Lovable auth-race regression (14 Nov 2026 MYT)

## A/B: regression reproduced and repaired without reverting QR changes
- At live/main source 7c0e462f2b28242741a450d9be9de41049af8f0a (after PR52, Lovable bot added server-only A102 QR boundaries) the editor-preview auth broker lost the per-key revision map for **a second time**. Comparing to PR52 merge 636465c989eaccdac14bfb78585e957c4ba20d10 shows missing revision map, stale-read discard, safe logout and A→B→A stale-response discard.
- Existing `preview-auth-storage-race.test.ts` reproduced 3 FAILED / 2 PASSED on new main. Reinstating **only** the previously reviewed `previewAuthStorage.ts` from 636465c... leaves QR server split and create boundary commits untouched.
- Green test across latest-main session QR boundary, host UI wizard, MCP QR attestation and auth: **22/22 PASS**. This is source regression proof; no source test proves live authenticated flows.

## Latest live environment
- GitHub main 7c0e462..., and Lovable latest source matches 7c0e462... at start of R80. Both public sites `/` currently return HTTP 200 and x-deployment-id **ebe98940-a451-44d3-81d5-541754fcd6a7**; deployment ID is runtime evidence but does not by itself prove it includes exact GitHub SHA.
- `SPLIT_HALVES_RELEASE_ENABLED=true` compiled into source. `staff_lens_enabled` master switch exists ON. **`split_halves_hosting` does NOT have a database row**, so `useFeatureFlag(...).enabled === true` fails closed. Hosts DO NOT see optional Split-Halves in new-session Step 2 until staff activates Admin > Features. Per-session choice defaults OFF (`split_halves: null`).
- The release is currently unused: production `session_split_halves` count=0, `session_split_halves_bookings` count=0. No real split member or host payment/attestation verified. Leaving global permission OFF avoids unintentionally opening the new workflow to all hosts during audit.
- In source, creator `/sessions/new` Step 2 shows `SplitHalvesHostSetup` only for Football/Futsal when feature enabled. Match segments 2/3/4; all packages must be paid OR all free; full package must exist; must have team lineup enabled; split recurrence not released. Existing sessions have host management editor, package changes require pre-start, no payment/participant history, no recurrence and global permission enabled. Staff Lens visual overlay is independent from this permission.

## Phase D controlled checklist (OPEN)
- [ ] Staff safely enables `split_halves_hosting` in Admin > Features as a conscious owner choice; verify host Step 2 default OFF and unselected legacy flat session unchanged.
- [ ] Create **controlled QA session** with known QA host account, all-free (e.g. 2 segments) using football and enabled lineup; member joins selecting 1H then FULL; no QR/payment/review fields on free; proper roster/position and capacity behavior; safely clean up QA.
- [ ] Use known authorized static DuitNow QR (not fabricated bank transfer), all-paid 1H/2H/FULL tiers; verify tier-specific MYR amount, unchanged QR payload, receipt/upload + Pay at Venue, host moderation with real permission and no automated approval. Verify mobile and desktop.
- [ ] Host edit existing pre-start session: enable/disable when no history, reject changes after any booking/payment, preserve financial ledger, ensure staff OFF hides new offer but does not destroy existing bookings.
- [ ] QA alternate user roles, gender/phone onboarding, denied self-attestation, overfill/duplicate joins, QR errors, inactive/cancelled/ended sessions, and deep links; verify live with signed-in browser on mobile 320/375/491.
- [ ] Confirm exact published GitHub SHA ↔ Lovable imported source ↔ production deployment via build metadata; reject production-only `version.json` build unknown as proof.

## Source references
- `src/lib/sessions/split-halves.ts`, `src/routes/sessions.new.tsx`, `src/components/sessions/SplitHalvesHostSetup.tsx`, `src/components/sessions/SplitHalvesEditView.tsx`, `src/lib/sessions/split-halves-edit.server.ts`, `src/routes/admin.features.tsx`, `src/integrations/supabase/previewAuthStorage.ts`.
- Groups for remaining owner annotations: G1 Sessions/Split-Halves; G2 Payments/Commerce; G3 Reviews/Attendance/XP; G4 Clubs/Hubs/Community; G5 Articles/SEO/AdSense; G6 Admin/Analytics/MCP; G7 Venue/Prayer/Weather/Arena; G8 Release/Auth/QA. Mark each individual annotation only after code+merge+deploy+real acceptance evidence; no fake overall completion.