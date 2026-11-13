# Spec036 R74 — club mobile overlap and tab visibility (2026-11-14 MYT)

## Owner evidence
New 5 browser screenshot annotations show /clubs/222ba8e7-4e26-4308-82dc-020cfd3032e8 at 491x814 and session picker/payment at /sessions/abb1befa-56cc-45e1-8393-2f95e527784f. Owner suspects club cover content collides and wants visible tabs; PR43 A102 needs actual segment-tier price display, staff controlled OFF/ON session editing, host payment console with chosen tier, and real QA.

## Phase A: concrete code reason
- `ClubHeader` raised the entire hero row `-mt-12` into a busy owner-supplied cover image. That can visually obscure club h1/name, location, share button, join action on narrow screens. No private data needs changing.
- R71 made tab scroller accessible and added swipe instruction but About still clips horizontally by default at 491px. Full tab visibility wins over hidden scroll at touch widths.
- Owner's payment screenshots depict **standard MYR 5** session `abb1befa...`, not proof that split mode is active. Do not mutate it for tests.
- A102 PR #43 remains a separate draft with revoked raw JOIN RPC grants; no production migration should deploy while secure joining is incomplete.

## Phase B: implementation
- Club banner remains (with no fabricated artwork), but name/metadata/crest/share/CTA sit in a z-indexed opaque `bg-background` information card with reduced overlap, border and padding.
- Club tabs `flex-wrap` at mobile sizes: all About/Crew/Sessions/Rankings/Overview visible without scrolling or misleading swipe text. Desktop retains single-row horizontal overflow; keyboard roving tabindex/aria remain.
- No backend, membership, article, SEO index, payment, or ad changes.

## Phase C/D release
- Focused regression: **41/41 PASS across five suites**, static code review zero findings. One test-router mock warning did not fail assertions. Two independent review axes: Standards (no new auth/payment changes, no hidden scrollbar on mobile, readable opaque surface) and Spec (matches owner #1/#2 cover+tabs; other #3-#5 remain tracked in PR43). Full 8GB protected guard; nonforce branch PR; exact GitHub main import to Lovable; public HTTP/release id and authenticated 491/375px screenshot QA.
- Keep owner annotations from screenshots #3-#5 attached to A102 review and QA ledger; do not falsely mark those completed by this club change.
