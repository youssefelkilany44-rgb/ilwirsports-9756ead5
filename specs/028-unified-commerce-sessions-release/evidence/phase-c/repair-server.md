# Spec 028 Phase C server repair

- Rail resolver: source changed to fail closed on binding, item, variant and product lookup failures or missing references. Focused baseline was red (5 failed, 4 passed), then `028-repair-rails.test.ts` passed 9/9 using the pinned loader and one worker. Public empty discovery remains supported.
- WhatsApp claim: separate enum migration then service-only transactional claim RPC and handler drafted. SQL authorization explicitly rejects NULL owner/guest checks and requires unexpired guest proof. Transaction and concurrency fixtures are pending independent execution.
- Competition fulfilment: service-only paid-order, binding, payment and target validation, target effect and binding completion drafted in one RPC; webhook and manual retry use that authority. Historical claimed bindings can be repaired only after the same checks. SQL fixture verification pending.
- Recovery: admin-only reason, state fingerprint, single-use token and durable request audit drafted for server function and existing MCP action. Integration and negative controls pending.
- Syntax-only TypeScript transpilation: 8 changed server files passed. This is not a typecheck or runtime proof.

NOT DONE: independent SQL/handler fixtures, TypeScript typecheck, lint, deployed/provider/database proof. No migration was applied and no build, push or publish was performed.
