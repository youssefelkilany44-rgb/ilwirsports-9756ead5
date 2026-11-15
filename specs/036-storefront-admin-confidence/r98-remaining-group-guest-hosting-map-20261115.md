# Spec 036 R98 — remaining groups after R97 (15 Nov 2026 MYT)

## Reconciled baseline (not reimplemented)
- GitHub main + Lovable synchronized at R97 merge SHA `608549b8ba38460b35eb192e488b200a83e9e208`.
- Stable production deployment UUID `4fb3ae1c-8ec2-4c79-a8e7-f789ef877929`, seen with HTTP 200 on `/`, `/sessions/map`, and annotated session route in the previous QA. Timestamp and header suffix are ephemeral; match only stable UUID.
- A132–A158 already coded and released across R95–R97. Preserve completed behavior and previous owner files. R97 real signed-in host and radar checks remain unverified.
- History tasks with stale '[ ] C release' from R90–R96 are historical checkpoints. No fresh code work until independent evidence establishes a new defect. Do not tick their role-specific D entries from source alone.

## Group G1 — browser-signed-out Hosting map route gate (R97 post-release QA finding)
Evidence: clean headless guest `/sessions/map?mode=hosting` stayed at map, displayed `0 hosted sessions · All locations` although no user was authenticated; the authenticated hosted query was correctly disabled and no private records were observed. Browsing public Discover was useful, 3 public nearby session cards shown.

Root: an SSR-safe client-only `beforeLoad` may be skipped on hydration; `requireAuthClient`'s 900ms ready timeout is not auth confirmation. Guest and unknown were not distinguished in Hosting UI. Auth hook `authConfirmed` intentionally separates these states.

R98 source:
- `src/lib/sessions/hosting-map-access.ts` pure state resolver for public, checking, authorized and sign-in.
- Public Discover remains available. Hosted query remains enabled ONLY for a real account; host ownership and RLS enforced on server. The route gates Hosted map surface until canonical user exists; guest confirmed state uses `/login?redirect=/sessions/map?mode=hosting` with safe UUID `focus` retention. Unknown auth does not prematurely log out an account; clear manual sign-in fallback.
- One-tap route back to Explore public sessions, including same-route state synchronization; no false '0 hosting' shell or leaked map markers.

## Group G5 — malformed map coordinates can take down Leaflet
Evidence: R97 `hostedMapLocations` already rejects nonfinite / out-of-range lat/lng, but `deriveMapMarkers` accepted any non-null values; one malformed imported venue can pass `999` to Leaflet. New filtering rejects strings, NaN/Infinity and out-of-range coordinates; (0,0) remains valid. Unmapped owned sessions stay in the separate list and no fake pin is drawn.

## QA / release gate
- [x] Baseline/auth source and prior R97 owner screenshots reviewed; PC WorkBuddy webapp-testing, security-review, code-review and Impeccable skill guidance consulted.
- [x] Targeted new test suite `036-r98-hosting-guest-map.test.ts`; 14 R98 tests and existing five suites, **60/60 passed** on first run.
- [ ] Full 8GB TypeScript, protected guard, code review, normal GitHub PR merge, Lovable exact imported merged SHA, production x-deployment-id and guest Chrome smoke. Never call source sync or pending deployment 'live'.
- [ ] Authenticated real host's visible sessions/private host pins, device-location accuracy and signed-in radar animation remain open without authorized role-separated browser access.
- [ ] Paid/venue QR, receipt, leave/rejoin, host moderation, review/XP migration and external AdSense/Google/FCM cannot be inferred from guest smoke. Do not make synthetic live financial or attendance records.

References: TanStack Router official authenticated routes and SSR/Selective SSR docs (public UI gate not an API authorization boundary); existing ILWIR `sessions.new.tsx` auth-confirmed hydration pattern; R97 map and R90–R96 backlog.
