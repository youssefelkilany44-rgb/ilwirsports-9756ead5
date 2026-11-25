# Agent03 Round10 public baseline — 25 November 2026

## Outcome and identity

**Public baseline completed with findings. The deployed commit is unverified.** This is evidence from https://ilwirsports.app, not acceptance of the pending Agent03 branch. Every successful version read returned `build: "unknown"`. Do not infer that any reviewed local commit was deployed.

The public version response body fingerprint in the follow-up was SHA256 `5287cf86719a4844b51aa348b013b3e9e68d7214096ff495193d5963bb4ead4f`. ETag and Last-Modified were absent. The x-deployment-id header was present but varied between consecutive requests; its raw value is omitted here. An identical unknown-version payload does not establish deployment stability. A deployment may have changed during either run.

The original run02 JSON contains `versionChanged: false` because its first harness only compared the build strings. That historical field is **not deployment-stability evidence**. The follow-up correctly records `versionChanged: null` and `UNVERIFIABLE_UNKNOWN_SHA`. Original reports are preserved.

## Environment, method and bounds

- Browser: Chrome 158.0.8127.88, headless, one fresh guest context at a time.
- Viewports: 320×812, 375×812, 768×900, 1280×900. Mobile emulation applied to the two narrow widths.
- Reduced motion was set to reduce; service workers were blocked. This is not PWA, native-device, translated RTL or screen-reader acceptance.
- Main matrix: 2026-11-25T00:01:10.376Z through 2026-11-25T00:05:59.149Z; process exit0, runtime298.65s.
- PDP readiness follow-up: 2026-11-25T00:07:36.143Z through 2026-11-25T00:11:21.288Z; process exit0, runtime226.27s.
- Exit0 means the observation run completed. It does not mean every UI or network check passed.
- No account fixture, password, session export or secret configuration was opened or inferred. No signup, cart, order, reaction, comment, notification or administrative form was submitted.
- Interactions were navigation to public URLs, clicks on observed public product links, and real Tab presses. The harness would activate an encountered native skip link only. Ordinary app requests were allowed.
- Each main-matrix page sampled eight Tab stops and recorded active element, outline/shadow, viewport position and focus-visible state. No complete WCAG compliance claim is made.
- Timings labelled snapshot elapsed include navigation, bounded network-idle waiting and an intentional settle delay. They are not TTI.
- Full-page screenshots can contain offscreen lazy images that have not loaded. A non-complete image or a cancelled media request is not sufficient evidence of a broken asset.

## Findings that need attention

1. **PDP at320px clips content at the right edge.** The visually inspected follow-up screenshot `run03-pdp/320-store-to-pdp.png` shows clipped heading, founding-player copy, package cards, size controls and kit-summary content. A size-selection CTA is visibly present. The document-level overflow metric is0 because clipped descendants can remain hidden without enlarging the document. Do not convert overflow0 into an assertion that all content fits.
2. **Store hydration errors recur.** All four run02 Store rows recorded a page error classified as hydration. In run03 it recurred at768 and1280; the successful320 Store row did not record it, and the375 Store navigation timed out. These observations cannot be attributed to a local candidate SHA.
3. **Blog has a nested main landmark.** At all four widths, /blog had two main elements and one nested main. This is a concrete landmark-structure issue.
4. **Clubs makes an unauthenticated request that returns401.** The request path was `/_serverFn/fb05e66ea25ebecad0a3a70fc7008453e189b4e80f3afc325eb1d56f0e700766`, on the same production origin. It occurred at every width. The rendered public Clubs screen remained available and showed its open-chapters empty state. Response bodies were not captured; this does not establish that the protected server endpoint should become public.
5. **Home loading was variable.** The inspected320 screenshot retained lower-page skeletons after a16,237ms observation; the1280 screenshot retained them after22,772ms. The inspected768 screenshot showed the interactive discovery content. No Home readiness acceptance is asserted.
6. **The first PDP snapshots were too early.** The original run02 clicks changed the URL but sampled Store/skeleton content. The follow-up explicitly waited up to15s for the native PDP success marker; all four direct PDP loads and all three attempted Store-to-PDP journeys reached it. Treat the first snapshots as early observations, not permanent navigation failures.
7. **One follow-up navigation timed out.** At375px /store timed out before the harness recorded its response status; its PDP click therefore was not attempted. The direct375 PDP subsequently loaded, with a13,136ms wait after DOMContentLoaded for the success marker. One version read in this period also failed with TypeError. No cause beyond the recorded timeout/network symptom is established.

## Main matrix: exact URL and viewport observations

Each screenshot below is under `run02/`. Main/nested is the number of main elements followed by nested main elements. Page errors and HTTP errors refer to the observation window for that route. No table row is an overall acceptance verdict.

| URL | Width px | HTTP | Document overflow px | Main/nested | Page errors | HTTP ≥400 | Screenshot |
|---|---:|---:|---:|---:|---:|---|---|
| https://ilwirsports.app/ | 320 | 200 | 0 | 1/0 | 0 | 0 | 320-home.png |
| https://ilwirsports.app/sessions | 320 | 200 | 0 | 1/0 | 0 | 0 | 320-sessions.png |
| https://ilwirsports.app/clubs | 320 | 200 | 0 | 1/0 | 0 | 401 | 320-clubs.png |
| https://ilwirsports.app/store | 320 | 200 | 0 | 1/0 | 1 | 0 | 320-store.png |
| https://ilwirsports.app/blog | 320 | 200 | 0 | 2/1 | 0 | 0 | 320-blog.png |
| https://ilwirsports.app/library | 320 | 200 | 0 | 1/0 | 0 | 0 | 320-library.png |
| https://ilwirsports.app/orders | 320 | 200 | 0 | 1/0 | 0 | 0 | 320-orders.png |
| https://ilwirsports.app/login | 320 | 200 | 0 | 1/0 | 0 | 0 | 320-login.png |
| https://ilwirsports.app/ | 375 | 200 | 0 | 1/0 | 0 | 0 | 375-home.png |
| https://ilwirsports.app/sessions | 375 | 200 | 0 | 1/0 | 0 | 0 | 375-sessions.png |
| https://ilwirsports.app/clubs | 375 | 200 | 0 | 1/0 | 0 | 401 | 375-clubs.png |
| https://ilwirsports.app/store | 375 | 200 | 0 | 1/0 | 1 | 0 | 375-store.png |
| https://ilwirsports.app/blog | 375 | 200 | 0 | 2/1 | 0 | 0 | 375-blog.png |
| https://ilwirsports.app/library | 375 | 200 | 0 | 1/0 | 0 | 0 | 375-library.png |
| https://ilwirsports.app/orders | 375 | 200 | 0 | 1/0 | 0 | 0 | 375-orders.png |
| https://ilwirsports.app/login | 375 | 200 | 0 | 1/0 | 0 | 0 | 375-login.png |
| https://ilwirsports.app/ | 768 | 200 | 0 | 1/0 | 0 | 0 | 768-home.png |
| https://ilwirsports.app/sessions | 768 | 200 | 0 | 1/0 | 0 | 0 | 768-sessions.png |
| https://ilwirsports.app/clubs | 768 | 200 | 0 | 1/0 | 0 | 401 | 768-clubs.png |
| https://ilwirsports.app/store | 768 | 200 | 0 | 1/0 | 1 | 0 | 768-store.png |
| https://ilwirsports.app/blog | 768 | 200 | 0 | 2/1 | 0 | 0 | 768-blog.png |
| https://ilwirsports.app/library | 768 | 200 | 0 | 1/0 | 0 | 0 | 768-library.png |
| https://ilwirsports.app/orders | 768 | 200 | 0 | 1/0 | 0 | 0 | 768-orders.png |
| https://ilwirsports.app/login | 768 | 200 | 0 | 1/0 | 0 | 0 | 768-login.png |
| https://ilwirsports.app/ | 1280 | 200 | 0 | 1/0 | 0 | 0 | 1280-home.png |
| https://ilwirsports.app/sessions | 1280 | 200 | 0 | 1/0 | 0 | 0 | 1280-sessions.png |
| https://ilwirsports.app/clubs | 1280 | 200 | 0 | 1/0 | 0 | 401 | 1280-clubs.png |
| https://ilwirsports.app/store | 1280 | 200 | 0 | 1/0 | 1 | 0 | 1280-store.png |
| https://ilwirsports.app/blog | 1280 | 200 | 0 | 2/1 | 0 | 0 | 1280-blog.png |
| https://ilwirsports.app/library | 1280 | 200 | 0 | 1/0 | 0 | 0 | 1280-library.png |
| https://ilwirsports.app/orders | 1280 | 200 | 0 | 1/0 | 0 | 0 | 1280-orders.png |
| https://ilwirsports.app/login | 1280 | 200 | 0 | 1/0 | 0 | 0 | 1280-login.png |

All32 document snapshots reported zero horizontal document overflow. The visual PDP clipping finding demonstrates the limit of that metric.

## PDP follow-up: explicit readiness

The target was discovered from the public Store: https://ilwirsports.app/product/ilwir-obsidian-energy. Direct readiness waits start after DOMContentLoaded. No size or purchase choice was submitted.

| URL | Width px | HTTP | Native PDP ready | Readiness wait ms | Page error category | Capture result |
|---|---:|---|---|---:|---|---|
| https://ilwirsports.app/store | 320 | 200 | n/a | n/a | none | complete |
| https://ilwirsports.app/product/ilwir-obsidian-energy | 320 | 200 | true | 2333 | none | complete |
| https://ilwirsports.app/store | 375 | not recorded | n/a | n/a | none | TimeoutError |
| https://ilwirsports.app/product/ilwir-obsidian-energy | 375 | 200 | true | 13136 | none | complete |
| https://ilwirsports.app/store | 768 | 200 | n/a | n/a | hydration | complete |
| https://ilwirsports.app/product/ilwir-obsidian-energy | 768 | 200 | true | 2316 | none | complete |
| https://ilwirsports.app/store | 1280 | 200 | n/a | n/a | hydration | complete |
| https://ilwirsports.app/product/ilwir-obsidian-energy | 1280 | 200 | true | 2394 | none | complete |

The following Store-to-PDP journeys were actually attempted. The375 journey was not attempted after its Store navigation timeout.

| Width px | Final URL | Native PDP ready | Readiness wait ms | Document overflow px | Screenshot under run03-pdp |
|---:|---|---|---:|---:|---|
| 320 | https://ilwirsports.app/product/ilwir-obsidian-energy | true | 3990 | 0 | 320-store-to-pdp.png |
| 768 | https://ilwirsports.app/product/ilwir-obsidian-energy | true | 2371 | 0 | 768-store-to-pdp.png |
| 1280 | https://ilwirsports.app/product/ilwir-obsidian-energy | true | 3374 | 0 | 1280-store-to-pdp.png |

The historical `ctaVisible` field in these reports checked only the first responsive CTA element. Its false value at narrow widths is not proof that the mobile CTA is absent. The320 screenshot visibly contains "Select a size to continue". The delivered harness now checks all matching responsive controls. No cart/order/purchase acceptance is claimed.

## Keyboard, guest restrictions, motion and media

All32 main-matrix pages recorded eight visible DOM focus targets with the browser's :focus-visible state. Computed outline and shadow values remain in the JSON; this is not a full audit of indicator contrast, occlusion, tab order or screen-reader semantics. No skip link was encountered in those sampled eight stops. Initial focus was the footer's Discover sessions link on Home/Sessions/Clubs, the logo on Store, Home on Blog, Back on Library/Orders, and Sign in on Login.

Guest Library and Orders showed sign-in prompts at all four widths and did not use the sampled private-empty-state wording. No entitlement, paid-original download, account-switch, authenticated or session-renewal journey was run. The375 Library screenshot says Sign in to continue and offers login/retry actions.

The browser's reduced-motion media query was true in every main-matrix snapshot. Home still had one or two running animations at sampling; other main-matrix routes reported zero. Those counts alone do not identify a WCAG motion violation. The public Sessions screenshot showed selected region New York without GPS permission, an empty nearby list and two sessions beyond the radius; no location permission was granted.

Store media cancellations were net::ERR_ABORTED, with2/2/3/2 such failures at320/375/768/1280. They are preserved separately from HTTP failures. Image alternative-text attributes were present in the captured image rows, including intentional empty alt values on decorative/duplicate frames. Main-matrix Login images had positive natural dimensions but were not yet complete at the snapshot. Some follow-up carousel frames were lazy/unready. The historical firstViewportBrokenImages field used vertical position only and can include horizontally offscreen carousel frames; it does not prove missing media. The delivered harness fixes the geometry test and calls these firstViewportUnreadyImages.

Visually inspected artifacts: run02/320-home.png, 320-store.png, 320-store-to-pdp.png, 375-sessions.png, 375-clubs.png, 375-library.png, 375-login.png, 375-blog.png, 768-home.png, 768-store.png, 1280-home.png, 1280-store.png; run03-pdp/320-store-to-pdp.png. Other captures have DOM evidence and stored screenshots but are not represented as separately visually reviewed here.

## Mobile laboratory samples

Exactly one cold and one warm /store sample,375×812, Chrome CDP4× CPU slowdown,150ms latency,1.6Mbps download and750kbps upload. Cache was cleared before the cold sample. These are laboratory observations under emulation, not field Core Web Vitals, INP, TTI, a performance improvement result or native-device results. The LCP and layout-shift values are what the observers had reported at the sample cutoff.

| Sample | TTFB ms | FCP ms | LCP observed ms | Max observed CLS window | Long tasks | Longest task ms | Observation cutoff ms | Timing events |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| cold | 3462 | 6076 | 6076 | 0.000321 | 4 | 418 | 11621 | 3988 |
| warm | 3502 | 4040 | 8812 | 0.000000 | 10 | 1625 | 10892 | 3988 |

The cold sample had not reported a load-event end at its cutoff. Warm loading was further advanced and its LCP candidate changed later, so the two numbers must not be presented as a controlled before/after comparison. Timing traces omit event arguments and URL payloads; both contain3988 events and neither hit the60,000-event cap. Their distinct SHA256 values are:

- Cold: `31F29AB9EEB6A8F875359A1BB650A74026BEFFF82B9DFE64C7560653A0B8941C`
- Warm: `B0DCBEC11952545C58E1B688CC79604C688ECB1703202B6C080EAA15F426976C`

No heap snapshots were attempted or taken by this public baseline. The earlier dedicated memory-plugin/configuration path was unavailable or rejected, and the rejected configuration probe was not repeated; this does not establish that the working Playwright CDP connection lacks heap support. No memory-leak or field-CWV claim is made.

## Evidence retention and reproduction

Untracked evidence root on the authorized device:

`D:/app/ilwir-omni-agent03-r10-accessibility/.qa/r10-public-baseline-20261125`

- `preflight/report.json`: initial public version response.
- `run01/report.json`: failed Chrome startup, zero routes; never a UI result.
- `run02/report.json`:32 direct observations,4 early PDP snapshots,2 laboratory samples; PNGs and timing traces alongside it.
- `run03-pdp/report.json`:8 direct observations,3 actual PDP journeys; PNGs alongside it.
- Each completed run retains its exact `harness.mjs`. Run02 source SHA256: `F1B56FE0EF3CBECDFD9B6AD2A165A61B5A04B2063D1521F6AD3091C769D14FCF`. Run03 source SHA256: `15968D7ABB6B1B49EDD10D4D9EAE9350C8B89CE0B9E350D28076DAC37BCC411E`.

The committed harness includes subsequent evidence-precision corrections: unknown-SHA classification, public-version payload and deployment-header fingerprints, explicit PDP readiness waiting, all-responsive-CTA inspection, viewport intersection for unready images, and safe startup/timeout summaries. Those final small precision edits were syntax-checked; no extra browser was started after the completed follow-up. Earlier artifacts were not rewritten to look like results from the revised harness.

For a future authorized run, supply an explicit origin and unique QA_OUT; use installed Chrome. The default matrix remains the eight public routes at320/375/768/1280. QA_ROUTES can narrow to supported read-only routes, QA_LAB=0 skips timing samples, and QA_SETTLE_MS can add a bounded observation delay. Do not supply authentication state or reuse this script as a purchase or deployment acceptance gate.

Only this sanitized summary and scripts/qa/public-baseline.mjs are intended for git. PNGs, captured response metadata, raw reports and timing traces remain untracked. No local build/server/full TypeScript check, new browser installation, external message or production change was part of this QA.
