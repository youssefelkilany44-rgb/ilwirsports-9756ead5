# Spec036 R101 — G5 public map GPS/city switching truth (15 Nov 2026 MYT)

## Baseline and reproduced evidence
- R100 GitHub main / Lovable import SHA a61d65b4f0ff87336f7240dbf310fced1ae6a086; live UUID 41c2fe9c-920d-47d2-b964-8a6048604e52. Guest Chrome showed two valid returned sessions and two actual markers above sheet at 320/375/535/768 px (4/4) without errors.
- Further read-only Chrome at 375px, GPS denied (simulated via Playwright permissions []): Choose city available; selecting Singapore changed search and displayed "Searching around Singapore · selected place", but source pill incorrectly said "Kuala Lumpur · Use GPS".
- With synthetic granted GPS coordinates in separate browser context, Choose city absent because entire chooser conditional on origin.source not being gps. This prevents browsing a different city while preserving device GPS permission.
- Marker click opened preview; tapping close backdrop at unobstructed coordinate worked. No preview-close defect established. No actual personal location read/written.
- Official Playwright BrowserContext grantPermissions/setGeolocation: https://playwright.dev/docs/api/class-browsercontext

## Source resolution
- Pure deriveMapBrowseLocation separates visible manual city from underlying device GPS, with correct manual override label in both granted and denied modes.
- Choose city always available in public Discover, not Hosting. Active GPS shows "Device GPS · active"; manual city shows selected city + "Use GPS" action and resets manual override only if clicked.
- City picker copy/icon accurate: "Location is off" only for blocked/unavailable browser GPS; otherwise "Choose a city". Cached GPS badge hidden during manual browsing.
- No database, session, payment, QR, attendance, device GPS storage or geocoder backend changes. All existing search query coordinates retained.

## Release and acceptance
- [x] R98 PR #72 merged/deployed with live guest Hosting redirect; real host QA still open.
- [x] R99 PR #73 test-only merged/imported; 51/51 T14 join suite and 82/82 combined pass, no unnecessary app republish.
- [x] R100 PR #74 merged/deployed, actual 2 visible map pins above sheet at 320/375/535/768 px, clean errors/overflow.
- [x] R101 public GPS granted/denied/manual browse defect independently reproduced and source changes prepared.
- [ ] R101 focused and full guard, GitHub PR, Lovable exact imported SHA and one deployment; live Chrome 320/375/535/768 granted/denied city switch and marker QA.
- [ ] Physical GPS/device, authenticated private hosting, paid/free two-role joining/receipts/moderation, provider data remain open; no synthetic payments/attendance.
