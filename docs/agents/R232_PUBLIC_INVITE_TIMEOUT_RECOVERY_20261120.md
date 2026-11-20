# Spec036 R232 — preserve verified public invite when enhancement preview times out

**Date:** 20 November 2026 MYT. Branch: \`fix/036-r232-invite-timeout-recovery\`.

## Real production repro on exact R231 deployment
- R231 source, secure atomic player-category migration, GitHub main and Lovable deploy 51e89a92-4e3d-4ead-8042-da5f1bef9019 independently live-accepted. 9/9 public HTTP200 routes and real anonymous Chrome mobile/desktop layout 9/9 without overflow/pageerror.
- However actual headless Chrome on a real public RSX Nov25 invite \`/join/rsx-9pm-to-11-pm-2\` at 375px initially rendered the correct SSR session information and **SIGN IN TO JOIN**, then after ~7s reverted to global \`Something went wrong\` error component. Another clean browser load of the same URL later succeeded; the bug is intermittent.
- A second deterministic Chrome console/repro run captured the actual diagnostic: \`TimeoutError: join link preview timed out after 3500ms\`, logged from \`router.defaultErrorComponent\`, despite SSR \`initialPreview.id\` already verified. Browser had HTTP200, no pageerror (React Query/router caught the failure); app's error-reporter backend itself was unavailable and did not record this incident in \`client_error_occurrences\`.
- The optional second browser \`previewSessionBySlug\` request is intended only to enhance public card details. Its rejected TanStack Query propagated into the global error handler, destroying the intact SSR sign-in link. This is not a booking/payment issue and not proof of a missing session.

## Small safe correction
- Preserve \`JOIN_SSR_PREVIEW_MS=2500\` and \`JOIN_CLIENT_PREVIEW_MS=3500\`, authenticated route guards and exact invite slug; no retries, longer waits, auth bypass or session writes.
- On optional client fetch timeout/error, record the existing categorical \`join.deeplink_load\` telemetry and resolve a **safe \`{found:false,unavailable:true}\` sentinel** rather than throwing into the global router error boundary. This sentinel is explicitly *not a valid session*; only real SSR \`initialPreview.id\` or a successful server function supplies an id.
- If real SSR session exists, leave its title, time, venue and functional \`/login?redirect=/join/<slug>\` sign-in link intact. No synthetic seat claim, no phone/category bypass.
- If SSR is missing and the client fetch fails, show the existing bounded retry recovery \`Session link is taking too long\`, **never** the expired link message. A genuinely completed \`{found:false}\` response still renders \`This invite has expired\`.
- Additional regression tests use actual route component mock and an intentionally never-resolving server function to exercise the 3500ms deadline as well as explicit backend failure, SSR preservation, unknown-vs-expired distinction and signed-in redirect; 7/7 focused PASS after change.

## Remaining acceptance
- [x] 7/7 focused route tests PASS; no invalid network call or fabricated source.
- [x] 87/87 broader join/WhatsApp guest preview, phone/category, paid/free, SSR and lineup regressions PASS; full committed 8GB TypeScript/security prepush guard and static diff review PASS.
- [x] Reviewed non-force PR #157 merged 334cc68766b465fea2b4581cc43ef7f6fa44e56e; exact Lovable source, one deployment 21a680e7-addf-4d20-b825-62d561eb8ffe, official x-deployment-id. 10/10 routes 200 on new release. 12/12 real anonymous Chrome opens (2 distinct real future slugs, 320/375/1280px, >8s after hydration) preserve correct title, sign-in redirect, no global error/overflow/uncaught JS.
- [ ] Signed-in real mobile/WhatsApp OAuth callback, new profile phone/category, paid QR/pay-at-venue, waitlist and last-seat remains unverified without consented isolated QA. No production guest button click, payment/booking or email sent.
- [ ] GitHub hosted CI pre-runner steps/null, GA4 key event admin writes, Google indexing, future Article Brain provider outputs and older Spec036 annotations remain separate.

**Source of truth:** this is a real, reproducible browser failure evidenced by console TimeoutError, not a guessed outage. Do not mark hosted CI or signed-in flows green from a guest preview fix.
