# Resource binding challenges

The actual scoped SDK transport now returns HTTP401 with a canonical Bearer invalid_token challenge and protected-resource metadata when an already verified token fails recipient/client binding. Token acceptance, signature/issuer/expiry checks, actual role enforcement, true SDK insufficient-scope403 behavior and canonical authorization remain unchanged. Metadata comes only from trusted SDK-validated configuration. The control-character sanitizer removes C0/DEL and preserves quote/backslash escaping without a lint suppression.

The original six-suite run preserved136passes/14failures across150cases: seven obsolete403 expectations, six ops fixtures expecting the old host projection, and one invalid SDK metadata URL fixture. The reviewed corrections retain all old assertions, model the real id,host_id projection, and add two invalid-metadata constructor negatives. Resource02 stopped at one no-control-regex lint finding before tests. Resource03 then passed151/152 but exposed a role test helper that discarded actual response headers. The one-line helper correction returns the actual headers after its unchanged body drain; all assertions are retained. Those failures remain separate evidence.

Actual corrected receipt agent01-resource-challenge-corrected-04.json: 152/152 native tests passed, no failures/pending, six suites. Full production/new-test lint0; five legacy files have zero introduced changed-line findings, with pre-existing lint debt retained. No full-file legacy lint success is claimed.

Independent source review CLEAR, SHA256 f59954b3d1d5b66e47e4c86065d4e9d0d7830d47d60395a5793eae3418b726ba; final role-header fixture review CLEAR, SHA256 2c548ca6224ec64888ceb5bf2df58ae4a832ea2669151a5896d5add781768e25. All14 formatter before/current hashes independently bound; formatting is equivalent. Exact committed pins:

- src/lib/mcp/domains/scoped-transport.server.ts: f8a17f48738d8838174cc12ded07e8ef17b8dcb0c94fbf94c6aecd7670103e9f
- src/test/omni-mcp-resource-challenge.test.ts: cee2a0806063e2e21557a8799d70c7cf6372076402b846f5f4a24c1b4499ef45
- src/test/omni-mcp-scoped-transport.test.ts: de0c38cfcf9fa9e45c0a125758520cb5abfeefe55cf932fa640fba64c81f90d9
- src/test/omni-mcp-request-correlation.test.ts: 33ffbbcf89bb2314116e6f5de0c9d5cd43553214abd9013189c9c9dd914b53d5
- src/test/omni-mcp-native-surfaces.test.ts: 4238589f59550f77f491e83e9660731acf0b578e6cb9bbd9340531a0dd4c8c48
- src/test/omni-mcp-ops-registration.test.ts: acbabfd16cd40e8612404a4e405058abda92fd8f80c4daf10aa1214f2c1b372a
- src/test/omni-mcp-role-envelope.test.ts: 97396e0a52b0cd013fe9d4bf7aff1559b7cf9be07b90544d18a944eea14f8c89

No dependency/SQL change or new tool; no deployed OAuth, connector refresh or live acceptance claim. Combined exact TypeScript/full guard and normal feature push remain subsequent gates. Agent05 owns integrated release.
