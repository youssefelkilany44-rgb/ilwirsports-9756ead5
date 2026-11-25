# Browser product tool contracts

The existing ilwir_store_list_visible_kits and ilwir_store_select_visible_kit callbacks now have concrete input/output contracts. Reads require one visible product root and at most 50 candidate buttons. Labels are bounded at 450 UTF-16 units and 256 descendant text nodes, including hidden text, with truthful truncation. Visibility, rendered geometry, disabled/inert/ARIA/fieldset/closed-details states and implicit form actions are checked.

Selection invokes the existing page button and reports a requested reversible selection. A thrown attempted action reports an unverified outcome. No checkout or payment is claimed. Unsupported browsers retain normal controls; cancellation, feature detection and cleanup are covered. ProductDetail and canonical page state are unchanged.

Exact independent review: CLEAR, /root/order_security_review; review SHA256 b08589f3b7bcf2bdaddd9a5cec3e5c6133a82db3c2a13fa3b41ab0ec6b4acbe1.

- src/lib/webmcp/store-product-contracts.ts: 570a71f68cc3593e642ddb3c13ad2c426ec9d5861e41500a9f11493323afa28a
- src/lib/webmcp/store-product-tools.ts: 73e9436912e7e726d6ab2219d1aa95772d3bb5ab35f29613658363baa43d4c80
- src/test/omni-webmcp-product-contracts.test.ts: dd6b6e649d78dc97dfec7ca8e83bbbfef1afaf3e13d8e17b068a54b45f3c8c1f
- src/test/034-webmcp-store-operations.test.ts: 7c20a5c94f2810cc08b64b880952091f49ab053b9ee60972ac6095c127fbb1d3

Recovered actual receipt agent01-webmcp-corrected-serialized-receipt-02.json: lint0, two suites 76/76 (67 new contract/traversal cases and 9 existing operation cases), finished 2026-11-25T02:35:27.890Z. Earlier failed receipts stay preserved. The legacy geometry fixture models actual rendered controls without weakening assertions. All final source pins were independently recovered.

These two browser tools are outside the merchant inventory. No backend, dependency, SQL or purchase change. The 256 bound counts text nodes, not all DOM nodes. Happy-dom callback tests do not establish deployed browser/PDP acceptance. Combined TypeScript/full guard, normal feature push, integration and live acceptance are separate gates.
