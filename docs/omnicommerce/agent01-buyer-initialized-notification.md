# Agent01: buyer MCP initialized notifications

The existing buyer RPC schema required a request ID before checking initialized notifications, so a normal ID-less notifications/initialized message was rejected. A separate strict notification envelope now accepts jsonrpc2.0, that exact method and optional object parameters. A supplied _meta must be an object; protocol parameter extensions remain allowed.

No request ID or extra envelope field is accepted by this notification branch. The general request schema remains ID-required, so an ID-less tools/call cannot dispatch a shopper operation. Explicit null, zero and empty-string IDs are distinguished from absence. An initialized message carrying an ID receives a constant invalid-request error with the same ID.

The existing real HTTP route already maps the null handler result to HTTP202, an empty body and Cache-Control:no-store. It required no change. Catalog, authentication, cart, checkout, order, descriptor and ordinary request/error behavior remain unchanged.

## Validation

The actual RPC handler, standard adapter and route POST callback passed 68/68 checks across the new focused suite and the two existing UCP suites. Tests retain the exact 13-tool discovery list and cover malformed notification envelopes, explicit IDs, ID-less operation refusal and normal nonfinancial calls. Only external/framework boundaries are simulated; the business handler is not replaced.

The new test passes full ESLint and changed server lines have no findings. Existing legacy formatting and any-type debt is retained or reduced. Independent final review read both complete files and matched the exact runtime receipt pins; remaining proposal differences are formatting only.

Final SHA256:
- customer-mcp.server.ts: b731f9c76d819390360a6f2b2aef8d173622170ae637532ea417ccaff9491d4c
- omni-ucp-initialized-notification.test.ts: 6bd9a38d3a39171cad7fb0cb066ed3f6c646c6b19a5541dfaf08d6fee1b09590

Evidence: agent01-ucp-notification-serialized-receipt-01.json, plus its lint and focused logs. Bounded validation ran under the exclusive shared lease using frozen dependencies. No live request, installation, build, checkout or account mutation was performed.

## Limits and follow-up

This fixes one notification boundary; it does not establish full UCP/MCP conformance or change fixed protocol negotiation/stateless transport behavior. The 13 buyer tools are outside the merchant tool inventory and must be tracked separately. Their wider output, pagination and security contracts remain independent work.

The existing standard cart adapter deliberately uses an opaque bearer handle as both internal cart fields. Persisting that handle as a primary key conflicts with the hash-only storage comment and warrants canonical design review. No external disclosure or authentication bypass was established; this notification change makes no cart-security acceptance claim.

Agent05 retains integrated release. The final combined candidate still needs its own TypeScript/full guard, normal feature push and deployed protocol acceptance.

Primary protocol references:
- https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle
- https://modelcontextprotocol.io/specification/2025-06-18/basic/transports
- https://github.com/modelcontextprotocol/modelcontextprotocol/blob/main/schema/2025-06-18/schema.ts
