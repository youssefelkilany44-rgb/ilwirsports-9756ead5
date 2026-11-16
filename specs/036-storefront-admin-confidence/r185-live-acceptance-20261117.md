# Spec036 R185 — Golden Week source and guest-live acceptance (17 Nov 2026 MYT)

## Baseline: no duplicated implementation
- Existing R184 payment lifecycle PR #103 was merged at ac2e9c5a6700; not altered or replayed.
- Existing local R185 worktree had implemented A191–A195 in commits 4ed120e4c and ce3286037. Review-only changes added Malay paginated-feed wording and hydration-safe card sheen in 4a1431762; feature PR #104 merged into main at **76127fc0c30b1c50da3f15d0ff06df1dfe464863**.
- Source touched 9 paths; no SQL migration, product/session/roster/payment/XP record update, new packages, or picker algorithm changes.

## Release evidence
- Dedicated source test 5/5 passed after review corrections; previous R185 three-suite focused 15/15 reported in source dossier.
- Protected 8GB TypeScript noEmit exit 0, pre-push main guard exit 0 (lockfile, migration scan, auth storage revision, SSR sanitizer, diff review, guard suites). Do not imply the whole historical test matrix passed: R185 dossier separately notes prior unrelated stale legacy test failures.
- GitHub PR #104 merged, exact Lovable get_project source SHA matched **76127fc0c30b**. Lovable publish requested with deployment ID **1c605bb6-b027-42d8-8744-fbfbde93c818**; source synchronization and live guest content verified separately.
- GitHub-hosted PR workflows appeared failed and job logs were unavailable (no steps shown); the same pattern appeared on prior merged PR #103. Do not say hosted CI succeeded. Exact API deployment request ID has NOT been cryptographically mapped to the x-deployment-id header.
- Public origin /sessions and RSX detail HTTP 200.
- Headless Chrome/Playwright guest discovery `https://ilwirsports.app/sessions`: **375px, 490px, 1280px** all showed GOLDEN WEEK, **1 PICKED**, actual **RSX 9pm to 11 pm**, Wed 18 Nov, 9:00–11:00 pm MYT. No erroneous NONE LIVE, no JavaScript page errors or document horizontal overflow. Read-only screenshot and results in owner's PC `D:/app/ilwirsports2/_qa/r185-discovery-qa.cjs`.
- Guest public RSX detail at **375px and 490px** displayed new **Automatic weekly selection by verified region** wording, attendance/QR/review conditions and **+60 XP** after verified attendance (Plus/Pro/Elite +30 additional where eligible). No JavaScript page errors or horizontal overflow. Earlier captures on old bundle showed the prior one-per-city copy; repeated later after publish demonstrated new content. At 1280px, one run showed sign-in gate, so DO NOT claim authenticated desktop detail acceptance.

## Strictly open
- Authentic signed-in 320/375/414/490/desktop user/host views and OS/app reduced motion/keyboard/touch acceptance; no production user login credentials used.
- Golden XP award worker post actual session ending 18 Nov 2026: confirm verified non-host eligibility, idempotent one ledger award, tier extra only where appropriate, no payment coupling; future action cannot be tested before it occurs.
- A196/A197 real host payment console leave/rejoin/approval/cancellation/refund and cross-device receipts; these were source-merged earlier and not repeated here.
- Exact live deployment header-to-request mapping and hosted CI infra diagnosis.
- R186+ editorial autopilot 3–5 quality posts/day and GSC/GA4 conversions, tracked separately from Golden; do not claim achieved.

No high-level Spec 036 item beyond A191–A195 guest-source UX was closed by this dossier.
