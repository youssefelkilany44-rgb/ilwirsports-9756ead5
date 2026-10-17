# PROMPT D: Live verification, Spec 021 v2 (Phase B task T059 finalizes this file)

```text
PHASE D (spec 021) on https://ilwirsports.app. Load: `e2e-testing`, `browser-qa`, `webapp-testing`,
`testing-accessibility-auditor`, `testing-evidence-collector`, `testing-reality-checker`, `canary-watch`.

Step 0 identity:
  - Read `curl -sI / | x-deployment-id`, the main bundle filename, and a marker string from the pushed diff found inside
    the bundle. Read /version.json too, but `build:"unknown"` is platform-owned and is NOT used to decide identity.
  - Bind every result to THREE identities, all recorded: (1) `x-deployment-id`, (2) the main bundle filename
    AND its content hash (sha256 of the served bundle), (3) the git SHA of the pushed commit the marker came from.
    A result that cannot name all three is recorded as unbound and cannot be used as GO evidence.
  - If the marker is not in the live bundle, every item is BLOCKED-ON-PUBLISH (never FAIL).

Accounts:
  - Use the env file outside the repo: C:/Users/joo/AppData/Local/Temp/ilwir-d5/qa-accounts.env
    (QA_ADMIN, QA_ADMIN2, QA_PLUS, QA_FREE, QA_FREE2, QA_FREE3).
  - Agents never type passwords. Signed-in lanes run only with owner-exported storageState; otherwise mark them BLOCKED.
  - There is no Pro account, so Scenario D is BLOCKED.

Lanes (≤4 at a time):
  - AUTH/I18N: SC-004, with 7 locales × /, /store, /sessions, /membership. Raw HTML h1 must be translated; 0 #418.
    Also check a 50-request mixed-locale run.
  - GATE: SC-005. QA_ADMIN2 (super_admin-only, if provisioned) opens all admin routes; a store_manager fixture is denied.
  - SESSIONS: radius-empty state → Widen / Show all, at 375 px and in RTL.
  - STORE: SC-002 (no qa-free-dua-card or qa-ramadan-training-plan in /store, PDP, sitemap, feeds, JSON-LD) and SC-003 (ads).
  - MCP: SC-008, G1–G10 on an owner-approved fixture product. One audit per change; 0 audits on retry.
  - MEMBERSHIPS: Scenarios B, C, E with corrected assertions:
      - Unbuilt perks (voices.all, support.priority, vip, leagues.coachTools, 5 host-ranking keys) show "Coming soon".
      - Barakah is absent.
      - An unknown tier is not shown as Free.
      - boost.24hMonthly and boost.7dMonthly are built.
      - Paid tiers proceed on the ad-hoc rail in sandbox only. No card entry.
    D = BLOCKED.
  - ADMIN: SC-006 and SC-007 (exact totals; the Journey shows the last 5 actions in under 30 s; read audited).
  - PRIVACY: SC-012, /deen network capture: 0 analytics, 0 ad or pixel requests. OD-5 aggregate is reported as a known blocker.
  - SECURITY: anon ACL re-check (qr_token, payment_qr_url → 401); the has_role catalog as read by the owner.
  - DESIGN-I18N-PERF and SEO: 375 px, RTL, 44 px targets, one h1, no overflow.
  - Deferred-area read-only cases from tasks T059 (Clubs, Flex, Team, Messaging): observe and record only.

PIP rows in scope of these lanes (from T059): 01:4.1, 02:4.1, 03:S3.1–S3.2, 04:C2.1–C2.3, 05:F2.1–F2.3, 06:T2.1–T2.4, 11:4.1, 12:4.1. Each deployed read-only inspection above is one named lane case.

Every finding records: where / observed / why / principle / severity P0–P3 / fix / how to verify, with evidence.
Also run the Senior Product Experience Auditor pass (score 0–100).
Report DID / EVIDENCE / FAILED / BLOCKED / NOT DONE / NEXT / SKILLS TABLE / self-score, and state GO or NO-GO.
HitPay LIVE stays NO-GO unless the owner explicitly authorizes otherwise.
```
