# Spec036 R95 — owner session detail, 15 screenshot annotations (15 Nov 2026 MYT)

## Phase A: grounded report and constraints
- Live user-provided screenshots and comments for session `246080c3-be24-47e6-81e2-5f83a8ca6875`, including the screenshot of a 1H RM12 / FULL RM18 session and scheduled Thu 3 Dec 2026, Unifi Arena, and user saying the previous QR issue is working. Browser comments are user QA evidence; not evidence of runtime stack traces.
- The owner requests exact opt-in split pricing, correct one-QR display, honest real-time join/leave/payment/audit state, visible selection confirmation, actionable host controls, venue conditions, WhatsApp lineup (distinct from player Community Builder referral share), luxury restrained UI and a protected Lovable deployment.
- Weather root confirmed in source: kickoff weather and air quality both requested only 3 forecast days. A 3 Dec session viewed 15 Nov is beyond model horizon, so generic "unavailable" is misleading. Open-Meteo API docs: weather forecast supports up to 16 days and AQI supports up to 7 days depending on coverage. Never invent a forecast beyond horizon. Commercial-license/API limits require operational verification.
- "Host controls couldn't load" is a component-boundary fallback, not a specific server error. Root exception **not observed**. Isolate host feature failure boundaries to preserve the remaining tools. Audit error connector failed internally, so do not claim this is fully repaired without authenticated browser evidence.

## Phase B: owner annotation ledger (A132–A146)
| ID | Owner comment | Source implementation | Phase D acceptance |
|---|---|---|---|
| A132 #1 | Minimize and warm yellow Pay as You Play card | Compact gold-accented fee strip in PremiumSessionCard | Mobile screenshot |
| A133 #2 | Hero price shows 1H + FULL instead of flat MYR18 | Hide flat payment chip only when split-mode config is active/checking; render configured tier chips | Actual session detail |
| A134 #3 | Session-details grouped payment chip matches opt-in, legacy unaffected | Same split tier component; off mode falls back to original grouped payment | Test with both modes |
| A135 #4 | Host controls failure | Wrap attendance, manage, quick actions, invites and capacity independently in ReportingErrorBoundary, so a child fault cannot erase the other controls | Logged-in host root stack + dashboard/QR/payment console |
| A136 #5 | Pending icon without yellow bubble, gentle animation | Transparent amber pending icon; reduced-motion-safe animation; confirmed retains visual check | Mobile pitch |
| A137 #6 | Conditions never misleadingly "unavailable" | Weather 16d / air 7d; far-out matchday labelled future forecast, no fake live data or pointless retry; fix WeatherCompanion render-time setState | Real source response near date + accessibility |
| A138 #7 | Sub spot shows ✓ after selecting | Pickable bench button aria-pressed, selected styling and checkmark | Real lineup picker |
| A139 #8 | Remove "information only" from approx halves | Brief accurate approximately N min per half | Spot flow |
| A140 #9 | Instructions reflect offered tiers not generic 1H/2H/FULL | Dynamic sorted tier list; neutral host rotation note | 2/3/4-segment fixtures |
| A141 #10 | Remove huge repeated payment amount box | Replace with compact line under "DuitNow QR · MYR 12" | QR payment sheet |
| A142 #11 | Keep only small package/amount line | Single quiet line (1H · MYR12) with host-amount warning | Payment sheet |
| A143 #12 | Leave removes stale payment console; rejoin chooses payment again | Close modal/highlight, clear only viewer cache after confirmed leave, invalidate split badge and bookings on join | Real leave/rejoin/ledger/receipt and host moderation |
| A144 #13 | 1H and FULL badges update without refresh | 15s foreground refetch and focus refresh; join/leave invalidates badge query | Realtime role-separated browser |
| A145 #14 | WhatsApp lineup package beside player, dynamic summary, energized text | Authorized member-scoped badge map appended beside tick, per-tier count and present prices, no invented precise H1/H2 assignment or private ids. Preserve off-mode string byte-identical | Real host share and WhatsApp delivery |
| A146 #15 | Community Builder affiliate share not host WhatsApp; premium title | Distinct referral CTA/link remains in PlayerShareSheet with per-channel attribution; clear relationship to Builder XP | Actual referral join attribution |

## Phase C tests, security invariants and source notes
- `src/test/036-r95-session-annotations.test.ts` exercises generated WhatsApp examples with 1H pending/FULL paid, off-mode byte stability, no private IDs, weather horizons, opt-in chip gating, host-isolation, leave cache clearing, bench selection, and separation of poster share.
- Existing focused payments/WhatsApp/picker/weather/card suites: **39/39 green** after updating assertions reflecting owner's explicitly requested copy changes.
- One earlier broad 10-file run: 71/94 passed; 23 failed, including old 1H copy expectations, and the historically documented older join-pick test mismatches. This must not be reported as whole-journey green; rerun and compare baseline separately.
- No migration or real payment mutation. Private signed QR remains verified by R94 server before paid hosting; no display amount overrides stored booking snapshots. The backend owns server join/leave, payment audit, refund decisions and moderation; this R95 code only clears client caches on successful leave, not financial rows.
- Physical device GPS and authentication-sensitive flows are independent ongoing acceptance; prior R92 simulated Malaysia GPS was not actual user's physical location.

## Phase C/D release checklist
- [ ] Final 8GB TypeScript, focused regression, review-diff, protected normal pre-push guard.
- [ ] Safe GitHub PR merge + record main SHA; wait Lovable imports **exact** SHA; call deploy once, verify live stable deployment UUID not only source sync.
- [ ] Real Chrome public at 320/375/505; no React hydration #418, no overflow, guest gating; protected host operations/paid join/leave/receipt/real WhatsApp attribution **not proven** without role-specific browser authorization.
- [ ] Update statuses only with evidence. Owner indicates R94 QR works currently; do not reset or reupload it.
