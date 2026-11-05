# Discovery implementation preview — not a final Phase A plan

The owner requested a structured workflow. This is a lane preview for planning, not permission for workers to start before Spec Kit analysis and ownership are complete. The configured Fable planning MCP was not available in this session; obtain the required independent planning/review capability or report its absence.

| Candidate slice | Starting ownership | Deliverable and proof | Dependency / handoff |
|---|---|---|---|
| Auth and privacy | `src/routes/login.tsx`, `src/routes/auth.callback.tsx`, relevant auth helpers/tests | Reproduce verified-but-stuck and invite continuation; prevent invite tokens entering analytics; test email, social, failure and recovery | Preserve redirect allowlist and account privacy; real provider proof in D |
| Preview-auth guard | `src/integrations/supabase/previewAuthStorage.ts`, existing guard tests | Restore late-response protections; rerun the four currently failing cases and negative controls | Preserve newer bot commits; do not claim phone login is caused by preview code |
| Session role/error | `src/routes/sessions.$sessionId.tsx`, scoped access and tests | Reproduce generic failure; keep role-scoped data and recoverable controls | Sole owner for shared detail-route changes requested by map/prayer |
| Chat | `src/routes/sessions_.$sessionId.chat.tsx`, chat delivery tests | Honest rejection, timeout, reconciliation and safe retry | Existing 028 T070; mobile slice requests composer edits from this owner |
| Mobile keyboard | `src/hooks/use-keyboard-inset.ts`, `src/components/layout/StickyActionBar.tsx`, `src/lib/native-bridge.ts`, focused tests | One coherent inset strategy per runtime, measured keyboard/bar geometry | Shared behavior affects more than sessions; coordinate chat route with chat owner |
| Store and MCP | Relevant existing product/MCP handlers, registry and tests after discovery | Verify tool catalogue, product/price/rail parity and negative role controls | Do not invent tool access or add unapproved product capabilities |
| Spec 028 continuation | Existing map and capacity worktrees, no duplicate implementation | Complete AQI/location/prayer and capacity proof; hand off exact reviewed diffs | Session-detail edits serialized; capacity migration requires isolated two-connection proof |

## Sequence and release evidence

1. Finish Phase 0 discovery where new capabilities need a product decision; complete Phase A clarify, plan, checklist, tasks and analyze. Map every requirement to an owned task and test. Use the existing canonical ledger for claims.
2. Phase B workers reproduce, repair and run focused tests in isolated worktrees; no production writes. Keep one heavy test/compiler process at a time.
3. Phase C coordinator reviews diffs, reconciles migrations and tracking, proves concurrency where necessary, performs only authorized safe SQL, runs the full guard and pushes normally. Preserve the latest bot changes and sandbox mode.
4. After authorized Publish, identify the exact deployed SHA and run the existing 26-case Phase D matrix with role, failure, two-client and mobile evidence. Return only failed journeys and dependencies through the scoped repair loop.

Migration timestamps, final file ownership, task-level commands and rollback details remain **undecided** until Phase A planning and live dependency review. No schedule or working-state guarantee is assumed.
