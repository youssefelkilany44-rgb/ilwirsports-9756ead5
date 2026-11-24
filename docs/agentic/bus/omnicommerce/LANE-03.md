# OmniCommerce — Agent 03 lane manifest

Status: candidate feature branch; integration and production acceptance HOLD. Round 2, 2026-11-24 MYT.

Branch: `feat/omnicommerce-03-theme-media`. Worktree: `D:/app/ilwir-omnicommerce-agent03`.
Upstream merged: `1673142b8190c57f034118159982c4671a6fd764` (merge `dd6a49314`). No force push.
Source head verified at remote: `6c1513dc9be28283da3337d593359b10780aa106`.

## Implemented and evidence
- Existing initial typed homepage/editor, staged/live version separation, public rendering, URL constraints: `99acc74ab`, `0d7023d84`, `3a46858a7`.
- Independent grid thumbnail and video poster, shared artwork picker, bounded staff-only public artwork upload with SHA-256 dedup and size/hash read-back, actual browser video decoding/seek/canvas JPEG capture, existing product media mutation tool extension: `9e133eda9debf1adf30cffcbc6f3faa9790c82cd`.
- Executable existing `draft_edit_store_section` preview/confirm, signed actor/target/revision/patch confirmation, atomic CAS and idempotent receipt, existing admin edit uses same SQL authority: `6c1513dc9be28283da3337d593359b10780aa106`.
- Final focused tests: `src/test/omnicommerce-03-homepage-confirm.test.ts`, `src/test/omnicommerce-03-media-controls.test.ts`: 6/6 passed after final source edits. Prior broader four suites 36/36 and six suites 51/51 at earlier checkpoints; do not sum overlapping runs.
- Real Chrome fixture via `scripts/verify-merchant-frame-browser.mjs`: decoded a generated two-color WebM, captured JPEG 160x90 at 1.5 seconds, sampled blue pixel RGBA [1,1,255,255], rejected invalid time. Local evidence `.qa/omnicommerce-03/captured-fixture-frame.jpg`, `.qa/omnicommerce-03/browser-frame-fixture.png`; this is isolated browser-function verification, not authenticated app or live-store QA.
- `git diff --check` and `scripts/review-diff.cjs --base origin/main`: clean; pre-push hook 0 blocking and 0 non-blocking; remote source SHA verified. Full TypeScript serial slot occupied by other agents; integration must obtain successful full TS/build before release. No independent fresh-context Goldfish run available; static review is not Goldfish.

## Migration reservation request — Agent 05 ONLY
`supabase/migrations/20261124190000_omnicommerce_homepage_confirm.sql` — SHA-256 of working file at candidate: `281D8E15BA6E3C609908DEFB6E3AE7C792EDA8CBEFFE7C6949077BA86854E988` (recompute from checked-out bytes before application; Git line-ending normalization may affect hash).
Dependency: existing homepage section tables and `20261017092000_store_safe_delete_and_audit.sql` (audit idempotency key). Creates `public.confirm_store_homepage_section_edit(uuid,uuid,timestamptz,jsonb,text)` with service-role-only execution; admin/super_admin/store_manager authorization rechecked, advisory lock + row lock, revision CAS, durable idempotent receipt; rejects direct publication. Review migration ordering and actual production schema before applying. Do not deploy callers before RPC is present. Reversal requires rollback of dependent callers first; drop only this newly introduced function if approved; preserve audit and existing tables. Disposable PGlite SQL test executed; no production application.

## Coordination
Agent 01: existing tool names unchanged, updated input schemas/actions for `draft_edit_store_section` and `store_manage_product_media`; refresh registry manifest/client discoverability and permission acceptance without duplicating names.
Agent 02: thumbnail and poster independently persist on existing product fields, no competing product pricing/stock authority. Check existing product save integration.
Agent 04: public artwork upload returns verified content URL/hash, not a paid file or publication event. Further shared asset integration pending.
Agent 05: review and integrate candidate into protected release; reserve/apply migration only through authorized connector; serial TS/build and authenticated QA; verify deployment and production. No Lovable AI messaging.

## Remaining / convergence
- Exact standalone master specification not recovered from shared ledger or project files. Current owner Round 2 assignment and original Agent03 message were used. Installed Spec Kit prerequisites ran but point at unrelated specs/033; do not change that lane or claim completed formal analyze/converge. Manual requirement check identified remaining tasks below.
- Shared asset catalog with signed upload/completion, private staging, metadata/folders, search, derivatives/crop/focal, video/3D/doc support, reference tracking and deletion, durable processing jobs/retry, remaining independent references.
- Full pages/templates/navigation, nested blocks, atomic multi-row reorder, all section kinds and dynamic sources, revision history/restore/scheduled release and corresponding MCP tools.
- Premium sharing links, QR, accurate OG/WhatsApp, redirects and validation.
- Actual authenticated end-to-end media upload, saved thumbnails/posters, page editing/publication/rollback, 320/375/768/desktop screenshots, live MCP and production verification. No production acceptance claimed.

Shared coordination: GitHub issue #186.
