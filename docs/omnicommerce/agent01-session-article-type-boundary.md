# Session article compiler boundary

The public client now exposes only from("articles"): unknown; the finite query-builder shape is internal. Returned receipts and rows remain unknown until existing runtime validation. Query order, selected fields, strict/default behavior, caller authorization and error handling are unchanged. The host join-lock SDK fixture supplies its required instructions field; all assertions remain.

This addresses actual TS2589 and missing-instructions diagnostics at parent 2c2d2a4dcf751d3745d6cc74ee01770ebe69788d. The original failed guard and complete compiler log are preserved.

Exact independent source review: CLEAR, /root/order_security_review; review SHA256 5fa69b35971e5d802c2065e69b9d847b1e99bbaeefc39b41fbcfba1710a62c35.

- src/lib/session-article/lookup.server.ts: 90a43ffcc9c6e99f5edbdd8d0e44a61d50884ec2c82d4d4c21bbb5f7f154a933
- src/test/omni-mcp-host-join-lock-contracts.test.ts: b46616e6a19285c9919e81ae7230988a67cc83c923355d7394f1b1cf2d9963b1

Actual receipt agent01-session-type-boundary-serialized-receipt-01.json: scoped full-file lint passed, session-core verifier passed with 39 disposable SQL assertions, and four native suites passed 183/183. Native tests finished 2026-11-25T06:46:49.813Z. Full TypeScript/protected guard remain pending at this source checkpoint. No dependency, database, payment, deployment or live-acceptance claim.
