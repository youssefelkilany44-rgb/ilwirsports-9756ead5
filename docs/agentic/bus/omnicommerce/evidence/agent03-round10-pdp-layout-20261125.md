# Agent03 Round10 — actual public PDP layout comparison

## Outcome

The temporary declarations from source fix 1a554bf4e597862452a615db28b5d6face574873 corrected the observed 320 px hero-grid expansion on the public PDP. The gallery and buy-box shrank from352 to288 px, bringing their right edge from368 to304 px inside the320 px viewport. The H1 wrapped to two lines, and the inspected after screenshot shows the founding copy, package choices, sizes, personalization controls and kit summary fitting.

This is an ephemeral layout comparison on https://ilwirsports.app/product/ilwir-obsidian-energy. It does not establish that the source fix or any Agent03 candidate is deployed. No purchase or other account mutation was attempted.

## Run receipt and scope

- Capture source commit:129b7cf9c9be0e905b05bfda0c7c61aece1fcfad.
- Capture source SHA256:a5e2eb105b17bcb55d6c277921857d230dff2e549bdaa4e5bf2f2e1edf0cdb5b.
- Source fix represented by temporary CSS:1a554bf4e597862452a615db28b5d6face574873.
- Report interval:2026-11-25T00:36:04.073Z–00:36:49.406Z.
- Remote wrapper PID43780 completed with exit0; reported process runtime46.16s.
- report.completed=true; browserDisconnected=true; deadlineHit=false.
- A fresh post-run process scan found zero Chrome/Chromium processes.
- Chrome158.0.8127.88, headless; fresh guest context per width, one at a time.
- Viewports320×812,375×812,768×900,1280×900; reduced motion enabled, service workers blocked.
- The native PDP success/gallery markers were required before measurement.
- Only public page navigation and temporary local DOM/CSS instrumentation were performed. No size, quantity, cart, claim, order or authentication action was submitted.

The preflight at00:35:30.565Z found no matching Chrome or validation/heavy process, with20132MiB physical and19660MiB virtual memory free. That is a point-in-time observation, not a performance-isolation guarantee for the whole interval. This run produces no performance benchmark or memory claim.

## Exact per-width observations

Every row below observed the same URL:
https://ilwirsports.app/product/ilwir-obsidian-energy

| Width px | HTTP | Non-rail out-of-viewport descendants before → after | Overflowing native controls after | Page errors | Console errors | HTTP ≥400 | Failed requests | Temporary patch removed |
|---:|---:|---:|---:|---:|---:|---:|---:|---|
|320|200|77 →2|0|0|0|0|0|true|
|375|200|2 →2|0|0|0|0|0|true|
|768|200|0 →0|0|0|0|0|2|true|
|1280|200|0 →0|0|0|0|0|0|true|

No per-width capture error was recorded. The two failed requests at768 were counted without URL or failure-text capture in this harness; their cause is unclassified. They are not evidence by themselves of broken assets.

The descendant scans visited322/318/323/318 elements at320/375/768/1280 respectively; no scan was truncated. Document scroll width equalled viewport width both before and after at all four widths. As the earlier screenshot demonstrated, document overflow0 alone does not establish that descendants fit.

| Width px | Gallery width before → after | Buy-box width before → after | Right edge before → after | H1 height before → after |
|---:|---:|---:|---|---:|
|320|352 →288|352 →288|Both368 →304|37.5 →75|
|375|352 →343|352 →343|Both368 →359|37.5 →37.5|
|768|640 →640|640 →640|Both704 →704|60 →60|
|1280|473.516 →473.516|430.484 →430.484|Gallery641.516; buy-box1112, unchanged|120 →120|

The remaining two narrow-width bounds belong to the package-card sheen spans. Source at the fix SHA, ProductDetail.tsx1646–1650, identifies them as aria-hidden, pointer-events-none, rotated decorations with negative horizontal insets. Their enclosing package buttons fit and clip the decoration with overflow-hidden. The after snapshots recorded no overflowing native controls.

At320 the gallery rail retained overflow-x:auto, clientWidth288 and scrollWidth352; at375 those widths were343 and352. The fix preserves the intended horizontal thumbnail rail. At768 the rail widths were640/640; at1280 they rounded to474/474.

Removing the patch restored gallery/buy-box widths to352 px at320 and375, and left the larger-width geometry unchanged. The320 restored descendant count was81 rather than the original77, and some vertical heights changed while the page continued loading. The run did not freeze asynchronous content, so not every height/count difference is attributable to the CSS. The reversible horizontal-width change is the relevant comparison.

## Visual review and remaining copy issue

Visually inspected:
-320-before.png and320-after-ephemeral.png.
-375-after-ephemeral.png.
-768-after-ephemeral.png.
-1280-after-ephemeral.png.

The three other before PNGs were captured and measured but were not separately visually reviewed. The768 before and after PNGs have identical hashes.

The320 and375 after screenshots show the thumbnail hint as "+0 more" despite a scrollable rail. ProductGallery.tsx576–584 at the source fix SHA derives the count from a hardcoded assumed capacity of five when video is present. This is a remaining copy defect; use an accurate visible/hidden count or a truthful generic scrolling hint. It does not justify re-expanding the grid. Root owns this follow-up.

The sticky size-selection CTA remains present in the narrow screenshots. This run did not exercise checkout or validate gallery keyboard/zoom interactions, screen readers, native hardware or PWA behavior.

## Deployment identity

Both public /version.json reads returned HTTP200 but no recognized40-character build SHA. The report classifies versionStability as UNVERIFIABLE_UNKNOWN_SHA and declaredShaChanged as null.

Both payloads had SHA256:
8fb0e9263a045e08d87fb3ae4e52c8da06db99a8623222b943af90e753a6766e

ETag was absent. Deployment-header fingerprints differed between reads; raw header values were not recorded. An identical unknown-version payload does not prove stable deployment. No candidate/deployment acceptance follows from this experiment.

## Evidence location and integrity

All raw artifacts remain untracked under:

D:/app/ilwir-omni-agent03-r10-accessibility/.qa/r10-pdp-layout-20261125-run01

The folder contains report.json, the verified frozen harness.mjs and eight PNGs. Sibling files r10-pdp-layout-20261125-run01.capture.log and r10-pdp-layout-20261125-run01.exit.json contain the capture/exit receipts.

| PNG | Bytes | SHA256 |
|---|---:|---|
|320-before.png|467312|3747ECB08FA865D396DA5FA2EADC195AF9915AC483B8F965C61E4190475050D5|
|320-after-ephemeral.png|460931|C4E49702980E825ED36684E3AFAC71ADD9A13E08B2CBD9DB278CF271BDA16E37|
|375-before.png|513483|B7D6BEBF37766BEBE98F4E9AC2BE44EC331D0CE280E840E545FB277393A39276|
|375-after-ephemeral.png|512071|F4DB8811DFC1D9B2E877796F17A25937F0514EDB017290555090871F15561AFF|
|768-before.png|902771|A0CC92EEBE9247D6E08EF41FB73BEF47610E9D07243BB9FEBBE488B53A115329|
|768-after-ephemeral.png|902771|A0CC92EEBE9247D6E08EF41FB73BEF47610E9D07243BB9FEBBE488B53A115329|
|1280-before.png|909201|03635840DDA00E2787723FEEF965C163F4DE01C39927906D487094C91BEAA3B5|
|1280-after-ephemeral.png|913265|1AA31577E66991420FD70327C466D37EF5D13F5BBE0C32D92EA254C80F7B84E8|

Only this sanitized evidence summary is intended for git. No raw screenshot, log, report, browser state or heap file is committed.

## Memory status

No heap snapshot was attempted or taken during this layout run, and the offline analyzer was not run. The source harness/analyzer were approved by root at129b7cf, but actual memory work remains held for shared capacity coordination. No memory-leak or field-CWV claim is made.
