# Merchant product-detail contracts

Strict projected and counted product-detail reads preserve requireStaff(STORE_ROLES) and canonical readiness. Refuse malformed, duplicate, wrong-parent, truncated or over-bound evidence. Child cohorts are bounded to1000 and the detail document to256KiB. Exclude arbitrary metadata/storage paths; recheck the parent while explicitly retaining sequential-read, not SQL-snapshot semantics.

## Verification

Original combined run144/165 exposed21failures. Exact original-code022 baseline39/52 independently established13pre-existing fixture failures: missing public available values and two missing product-agent article ownership markers. Four fixture lines were corrected, every existing assertion retained, and missing/zero-availability refusal controls added. That repaired original-code baseline passed53/53 before any detail fixture correction.

Separately reviewed counted-detail and realSDK fixture corrections retain price, authorization and no-I/O assertions, require actual JSON-RPC refusal and exact401 challenge, and add incomplete-read controls.

Final175/175 in3complete native suites, no skipped tests; full6file and changed-line022 lint passed. Actual formatted export independently SOURCE CLEAR. Original and corrected failures remain in agent01-share-commit-merchant-baseline-01.json, agent01-merchant-original-baseline-01.json, agent01-merchant-original-corrected-native-01.json and agent01-merchant-detail-corrected-02.json. Final source review SHA256 b25bac74099e6121c7111ac8a91d6e578dc737c2601607d49825f11fdff03452.

No SQL, dependency, canonical business policy, inventory/price/feed/article service change. Native signed-SDK fixtures do not establish live RLS, production completeness or deployment. Official inventory, combined TypeScript/fullguard, feature push and Agent05 release remain subsequent gates.

## Exact final sources

- src/lib/mcp/tools/admin-get-product-detail.ts: 9c18ecd8f0a676c3411db61b92df652c7a7e505e4be733ad44cb830ccf356bdd
- src/lib/mcp/product-detail-read.server.ts: f8b68295bd5a3e80ecb5f7a9ea509b8cbbf47c7cf33ce5908436001fe0b7d043
- src/lib/mcp/product-detail-contracts.server.ts: a74eebcf209299eb35938f559d3754eff371d93e9e9edf676e64ae3995083c52
- src/test/omni-merchant-product-detail-read.test.ts: 91e0c9cf31a37496b01b17159f9fb243b2c7466d74832ee535f8c8eb2958141c
- src/test/omni-mcp-product-detail-sdk.test.ts: ee60a578af6d1e8e5db69b73b5cf456b6902081f5dbf1e50e4cf2f5f892f0d43
- src/test/support/merchant-product-detail-boundary.ts: 4f15921ec5f12c159ef445a8ba987d82e02e26c23e22128783f0fa5082e27ad2
- src/test/022-sm-store-mcp-matrix.test.ts: 695c103da8317198d3ab165522d8c38fefa0801ab029e71f0f4b1061c38943cd
