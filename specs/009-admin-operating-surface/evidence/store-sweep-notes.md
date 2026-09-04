# Store sweep run notes (S-W01/S-W02 evidence)

Target: https://ilwirsports.app
Measured production build SHA: 9b390be1a (frozen at run start from /version.json; stamped on every row)
Discovered store route files: 25 (required: 25)
Classes: A=21; B=4; C=0; D=0; UNCLASSIFIED=0

## Method (mirrors W0 exactly unless noted)

- Route discovery: src/routes files matching /^admin\.store(\..*)?\.tsx$/, createFileRoute path per file, `$Param` segments opened as `__a3_missing__` (deliberately absent identifier — never a data-read claim).
- Admin session: minted via `node scripts/qa-auth.mjs --json` (script reads the owner-provisioned vault; no password handled or typed), seeded via page.addInitScript BEFORE navigation under the supabase-js storage key derived from the token's own iss; expires_at from the token's own exp. Hold-checked on /admin with up to 3 attempts (W0 pattern).
- Per-route signal: console errors + HTTP>=400 + navigation error + login redirect + body failure regex — identical to W0. Safe observation only: no publish/refund/payout/store-mutation action sent.
- Demo gate: W0 assigns D only with an owner-settled demo-data answer per file; none exists for any store route, so no D is claimed from this pass. C is unassigned (W0's C came from its deep-link control, which belongs to the W0 route set).
- Reachability preflight: version.json unreachable (or missing build) throws UNREACHABLE before any auth step — never recorded as an auth failure.

## Non-admin control

- member token on /admin/store/products: final=/admin/login; body=non-empty/no-empty signal (Admin console Restricted area · staff only Sign in OR Continue with Google Unauthorized access is prohibited. EXPLORE THE NETWORK Discover s)
- Member token minted via `node scripts/qa-auth.mjs --json --role member` (the script has no --admin flag; admin is its default, so the member mint must name --role member explicitly). Fresh browser context, addInitScript seeding before navigation, observe-only.
- Purpose: distinguish an empty-but-permitted surface from a not-permitted redirect. A role-guard redirect lands on / (admin-only notice), NOT /admin/login — that split is the control's signal.

## Not done here (left for the orchestrator / other lanes)

- S-W06 merge and its 116-total assertion (91 W0 + 25 store). This spec writes store.md only and never touches inventory/README.md or any other inventory file.
- No product-code change (nothing under src/ touched). No per-route write-path or purchase-flow proof — breadth classification only.

## Voided runs (wrong-origin navigation, caught by cross-check — read before trusting any earlier store.md)

- Two consecutive runs classified a 404 body (`Not Found / The requested URL was not found on the server...`, all 25 rows B) that did NOT come from production.
- Cause: the spec navigated fixture-relative URLs, and the lane gate sets no PLAYWRIGHT_BASE_URL, so the fixture baseURL defaulted to http://localhost:8080 — where an unrelated local server (Werkzeug-style 404 page, verified by direct curl) answered every path with 404. The version.json SHA was still production's, which masked the origin mismatch.
- Caught because an independent absolute-URL probe (same seeding, same build d2b1d7a46) returned document 200 + the real admin shell on /admin/store/products while the sweep reported 404 on the same path minutes apart.
- Fix applied in-spec: all navigations are absolute BASE-prefixed URLs, and the /admin hold-check requires document HTTP 200 (a 404 document keeps its path, so the old path-only check passed vacuously). Only the run AFTER this fix counts; rows above are from that run.