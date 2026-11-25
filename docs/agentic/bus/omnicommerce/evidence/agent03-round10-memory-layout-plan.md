# Agent03 Round10 memory and PDP layout QA plan

## Status and source scope

Source preparation only. No browser, snapshot, layout experiment or memory result is represented by this plan. Execute only after the root releases the shared browser/validation slot. Existing production baseline findings remain in the separate public-baseline evidence report.

The layout hypothesis comes from commit 1a554bf4e597862452a615db28b5d6face574873: explicit shrinkable PDP hero grid tracks, min-width:0 on the hero and its two columns, and min-width:0/max-width:100% on the gallery wrapper. The temporary comparison does not deploy that commit or establish that it is deployed.

Files:
- scripts/qa/public-pdp-memory-layout.mjs — explicit opt-in browser capture.
- scripts/qa/heap-retainers.mjs — separate offline numeric graph analysis after Chrome closes.

## Authorization and environment

Only https://ilwirsports.app, the already observed /product/ilwir-obsidian-energy, and its public /store return path are in scope. Use the installed Chrome at C:/Program Files/Google/Chrome/Application/chrome.exe with a fresh guest context, reduced motion and blocked service workers. No credentials, auth state, configuration files, form submissions, cart/order actions, downloads, messages or production writes are involved.

The complete owner-requested memory-leak-debugging skill was reread. Its dedicated MCP heap-summary and retainer methods are absent from the current tool registry; this is not a statement that heap profiling is unavailable. The owner explicitly authorized the working Playwright CDP fallback. The harness attempts the standard HeapProfiler methods at runtime and records a blocker if they fail. It does not revisit the rejected configuration probe.

Raw heaps contain application strings even in a guest session. They remain under a unique ignored .qa directory, never enter git, never appear in tool output, and are never read into the model. The offline analyzer reads them locally with hard bounds and emits only fixed categories, numeric data and name/property fingerprints.

## Memory sequence

1. Open public Store. Warm one actual Store-link -> PDP -> gallery viewer -> close -> PDP Back -> Store cycle, including right/left gallery navigation.
2. Require the same performance.timeOrigin throughout; a full-document navigation invalidates the comparison and stops capture.
3. At Store, collect garbage twice, collect Runtime heap usage, DOM/listener counters and selected Performance metrics, then save the baseline snapshot.
4. Repeat the same actual public journey ten times. Reverse and unmount the first nine cycles. Leave the tenth viewer open for the target snapshot.
5. Close the viewer and return to Store through the existing Back action. Confirm the PDP is unmounted; collect the final GC-normalized metrics and snapshot.
6. Detach CDP and close the guest context and browser. Only then run the offline analyzer.

This is one combined public route/gallery lifecycle scenario. It does not separately cover every app tab, authenticated flows, service-worker/PWA retention, video playback, GPU memory or native hardware.

## Analysis and interpretation

The analyzer verifies the three capture hashes, matching document identity, ten completed cycles, correct baseline/final Store state and closed Chrome. It reads one snapshot at a time and releases its graph before reading the next. It compares class fingerprints, node counts and shallow sizes.

Final-state objects whose IDs were absent from baseline are candidates for investigation, not proof of new application allocations or a leak. Direct detachedness=2 nodes receive first priority; remaining candidates represent the largest positive object/native/closure class growth. At most six representative objects receive an incoming-retainer summary and a breadth-first path toward the synthetic root, excluding weak edges.

No dominator tree, retained-size estimate, DOM-detachedness propagation or source-code attribution is implemented. String contents are not emitted. A strong graph path establishes recorded reachability only. Expected query caches, loaded modules, image resources and profiler overhead must be distinguished from an unintended lifetime before proposing a fix. One warmed ten-cycle run cannot establish an unbounded trend or rule out leaks. The analyzer always labels completed output OBSERVATIONS_ONLY_REVIEW_REQUIRED.

Primary protocol/schema references:
- https://chromedevtools.github.io/devtools-protocol/tot/HeapProfiler/
- https://chromedevtools.github.io/devtools-protocol/tot/Memory/
- https://v8.github.io/api/head/classv8_1_1EmbedderGraph_1_1Node.html — unknown=0, attached=1, detached=2.
- https://chromium.googlesource.com/devtools/devtools-frontend/+/e343bdfafbbee2aac647db0915cb766dcaf04122/front_end/entrypoints/heap_snapshot_worker/HeapSnapshot.ts

## Temporary layout comparison

At each of 320, 375, 768 and 1280 px, use a new guest context and the native PDP success/gallery markers. Locate and validate the gallery's two-child grid section; fail that row if the expected structure is absent.

Record the hero, gallery, buy-box and H1 bounds, computed grid/min/max widths, descendant horizontal bounds, clipping ancestors, native-control overflow and thumbnail rail dimensions. Explicitly classify gallery carousel/thumbnail descendants so intended horizontal scrolling is distinguishable from clipped purchase content. The scan is capped and reports truncation.

Capture a before screenshot, add one isolated style element with the exact committed min-width/grid/max-width declarations, capture after bounds and an after screenshot, then remove the temporary style/markers and record restored bounds. The 1024 px media threshold corresponds to the unchanged lg breakpoint. No text, product data, selectors, forms, navigation behavior or thumbnail scrolling is replaced.

An improvement proves only the effect of those temporary declarations on the observed deployed DOM. Unknown production SHA, deployment changes during the run, different compiled markup or an already fixed deployment limit the inference. The harness records version payload/header fingerprints and classifies unknown SHA explicitly.

## Resource bounds

| Operation | Bound |
|---|---|
| Browser concurrency | One context/page at a time |
| Browser active budget | Layout240s; memory360s |
| Cleanup envelope | CDP5s, context10s, browser15s, final version read10s |
| Heap capture | Exactly3 intended snapshots, each at most96MiB and60s |
| GC | Two explicit passes per snapshot, each at most15s |
| Layout output | Eight intended PNGs; full-page only when document height <=12000px |
| Layout DOM scan |1200 elements,100 overflow rows,50 overflowing controls per state |
| Offline graph |96MiB/file,600000 nodes,4000000 edges,30000 groups |
| Offline process | Node heap <=768MiB requested;120s checked analysis budget |
| Retaining paths | Six objects,50000 visited nodes/path, depth30,12 immediate retainers |

Timeouts, partial snapshots, parser bounds, unsupported CDP methods and incomplete cleanup are blockers to the corresponding claim. Capture exit0 or analyzer completion is never an application acceptance or leak-free verdict.

## Commands for the released slot

Run from D:/app/ilwir-omni-agent03-r10-accessibility. Each capture requires a new QA_OUT beneath that worktree's .qa. Without --run, both scripts print a plan only and perform no network/browser/snapshot reads.

Short layout comparison first:

    $env:QA_OUT='.qa/r10-pdp-layout-unique-run'
    node --max-old-space-size=512 scripts/qa/public-pdp-memory-layout.mjs layout https://ilwirsports.app --run

Memory capture only after separate capacity approval:

    $env:QA_OUT='.qa/r10-pdp-memory-unique-run'
    node --max-old-space-size=512 scripts/qa/public-pdp-memory-layout.mjs memory https://ilwirsports.app --run

After Chrome is confirmed closed, analyze that same memory output:

    node --expose-gc --max-old-space-size=768 scripts/qa/heap-retainers.mjs .qa/r10-pdp-memory-unique-run --run

A small synthetic graph check is available with --self-check. It checks a strong root path, weak-only exclusion, node identity/detachedness and absence of a sentinel private value from output; it is not a real heap or app test. No raw JSON/heap strings should be printed during review. Commit only source and a later sanitized evidence summary.

## Source preparation verification

Both scripts passed node --check in a local, isolated source-check directory. The offline analyzer's five synthetic graph assertions passed with a128MiB Node heap; no real snapshots were read. These checks did not start Chrome, call the production app or use the shared Windows validation slot. CDP heap capability and real layout/memory behavior remain untested until an authorized run.
