# Spec 028 — Phase D prompt (live verification; decides whether A→D runs again)

Precondition: live `/version.json` commit = pushed SHA. Otherwise stop: `BLOCKED-BUILD-IDENTITY`.
Rules: live site only, real click paths, read-only DB checks, no test files (D1), sandbox payments only, test identities owned by the owner.

## Lanes (one agent each, parallel; each writes `evidence/phase-d/<lane>.md`)
AUTH · SESSIONS · STORE · PAY · MCP · MEMBERSHIPS · FLEX · TEAM · PUSH · EMAIL · SECURITY · ADMIN UX · DESIGN/I18N/PERF · SEO.
Each lane: run quickstart click paths relevant to it at 375 / 768 / 1280, signed-out + Free + one paid tier (PRD matrix), record console errors, network 4xx/5xx, screenshots or written observations, evidence class.

## Special checks
- **PUSH (D6)**: Android Studio → Device Manager → Pixel with a *Google Play* system image (API 34+) → Chrome → ilwirsports.app → sign in → allow notifications → confirm a row in `fcm_tokens` → send a test push from admin → notification shows (EMULATOR). Desktop Chrome and Edge same. iOS: real iPhone iOS 16.4+, Add to Home Screen, open PWA, allow → owner-gated REAL_DEVICE.
- **SESSIONS / T038 live half**: run the host flow CP7 end to end on two devices; check lineup realtime ≤ 2 s; signed-out page CP6.
- **Prayer / Overpass bug calls**: invalid coordinates, airplane mode, slow 3G, repeated rapid calls (expect back-off, no crash), location denied → friendly state.
- **PAY**: CP1–CP4 in sandbox; confirm DuitNow hidden while not configured; never switch to live.
- **MCP**: reconnect ILWIR connector; `echo`, count 155 tools, read-only analytics, one draft mutation with confirm token + audit read-back.
- **SEO**: Rich Results test on a PDP (Product/Offer valid, no AggregateRating).
- **PERF/A11y**: Lighthouse mobile on `/store`, a PDP, `/sessions/<id>`; CLS ≤ 0.1 at 375/390/430/768; keyboard + reduced motion.

## Mission Control score (100)
Functional journeys J1–J10 pass: 40 · Error gate (0 console errors, 0 5xx, 0 whole-page boundaries): 20 · UX/luxury feel (design checklist): 20 · Performance: 10 · Accessibility: 10.

## EXIT rule
GO only if: 100 % of non-owner-gated rows verified at their target class AND 0 P0/P1 open AND error gate = 0 AND score ≥ 80.
Else NO-GO → write Phase R rows (`R-001 …` with route, steps, expected, actual, severity) into `specs/028-…/phase-r.md` and re-open the lanes listed.

## Frontier variant prompt
```
You are the Phase D lead for ILWIR SPORTS Spec 028. Print model id. Verify /version.json = pushed SHA. Spawn one sub-agent per lane above with webapp-testing, frontend-lighthouse, design-persona-walkthrough, testing-accessibility-auditor skills (auto-discover). Collect evidence, compute Mission Control score, apply EXIT rule. Last line: GO  or  NO-GO → re-opened lanes <list>.
```

## Cheap variant prompt
```
You are a Phase D tester. Print model id. Open https://ilwirsports.app/version.json and paste it. Then do quickstart.md click paths CP1–CP8 one by one on a 375 px window. For each write: PASS/FAIL, what you saw, console errors. Do not change code or data. Do not pay with real money. Then fill the Mission Control score table with numbers only from your PASS/FAIL list. Last line: GO or NO-GO → re-opened lanes <list>.
```
