# Article share contracts

The existing share_article tool now validates direct input and its concrete projected output, retaining caller RLS, the same seven selected article fields, exact slug/published predicates and one captured due-time cutoff. Only explicit own error=null/data=null establishes absence; malformed/incomplete receipts and future microseconds are unavailable. Safe bounded HTTPS/relative-image handling preserves existing default images, empty excerpts and Unicode share links. Private IDs and unselected metadata are excluded. No social publishing or canonical policy change.

Actual baseline99/102 exposed only three obsolete non-UUID positive fixtures. The separately reviewed UUID literals/privacy assertion retain all existing assertions. Original no-control-regex lint failure was corrected with an equivalent C0/DEL predicate; format-only changes then independently bound to the reviewed source.

Actual corrected receipt agent01-share-article-corrected-02.json:102/102 in3complete suites, full helper/adapter/new-test lint0, two legacy changed-line findings0. Legacy whole-file debt remains recorded; no full-file legacy lint claim. Source review CLEAR SHA256 7cec1fbef5b0bca6076e7b89704aa3d58f4ee75ab652d008d7fcff7c0b3edfb1.

- src/lib/mcp/article-share-contracts.server.ts: ba868797996b8a2cfcbc95e0089452f16e2c19633e41ee12181602216dc35b32
- src/lib/mcp/tools/share-article.ts: ff2c77f1bad4b19aee25927e2b937af2c7788f7aaf5effe599f567b9c436e79a
- src/test/omni-mcp-share-article-contracts.test.ts: 3ff4d725beb4d5445c08fe9815774af5886627ce3e1987669b8fab505ae321c4
- src/test/025-share-article.test.ts: 4afd4a4a3bf3c44670294892b064a9656d9988fff3172937d541786d8b84ef35
- src/test/022-rv-mcp-content.test.ts: 5d4b80759991860f48317cc0a66246ba6f8809d2d8b0e2bd1850555a3adce1fc

The real installed-SDK fixture exercises listing, invocation and output serialization without OAuth configuration; it is not deployed OAuth/RLS, live article or image availability acceptance. Inventory regeneration, combined TypeScript/protected guard and feature push remain subsequent gates. No SQL/dependency or canonical policy change.
