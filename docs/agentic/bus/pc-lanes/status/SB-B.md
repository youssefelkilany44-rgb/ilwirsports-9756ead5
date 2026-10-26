# SB-B lane status

Updated: 2026-10-27 MYT.

## SB-04 — recurrence labels

- DID: Retained the existing recurrence map in `src/components/sessions/SessionChips.tsx`. Repaired the four added keys in all seven locales in `src/lib/i18n.tsx`; each label is now a valid single-line string with the supplied machine-drafted wording. Kept the SB-33 native-review marker.
- EVIDENCE: Initial focused run of `src/test/recurring-sessions.test.ts` failed at i18n.tsx:589 with an unterminated string literal. After repair, the suite passed 8/8. Negative control changed the daily mapping to weekly; the suite failed 1/8 at `src/test/recurring-sessions.test.ts:14`, then passed 8/8 after byte-identical restore of SessionChips.tsx (SHA-256 `986EA4093D1D20D295A16F356DBCBF50751F3F0558D541467FB69B8E1758BA60`). `git diff --check` passed. Locale checks found all four keys exactly seven times.
- LIMIT: ms/ar/id/tr/ur/fr copy remains machine-drafted pending native-speaker review; owner decisions still ask who will review, with ar/ur priority.
- NOT DONE: SB-22, SB-05 and T082 remain open.
- NEXT: SB-22, then SB-05.
- SKILLS: Read `fable-5.1-intelligence-superpowers`, `tdd`, and `accessibility` SKILL.md files directly; Skill tool is unavailable in this session.
## SB-12 — chip-state coverage

- DID: Added `src/test/session-chip-states.test.tsx` with a null-backed default fixture and a populated fixture that maps every emitted chip key to one or more source fields. No card or builder source change was needed; this is a builder-seam behavior test, not a rendered UI test.
- EVIDENCE: Focused suite passed 2/2 at final state. Negative control injected `x:unbacked`; both tests failed (2/2) at `src/test/session-chip-states.test.tsx:16` and `:78`. `SessionChips.tsx` was restored byte-identically (SHA-256 `986EA4093D1D20D295A16F356DBCBF50751F3F0558D541467FB69B8E1758BA60`). `git diff --check` passed.
- NOT DONE: SB-22, SB-05 and T082 remain open.
- NEXT: SB-22 sessions-tab/map pins and dead-code check.
## SB-22 / T082 pins (resumed)
- Files: src/routes/_tabs.sessions.tsx (unused showMap/mapMarkers/SessionMapView import removed), src/test/022-ux-a11y.test.tsx (F3/F4 pins retargeted, SB-22 + SB-05 pins added).
- Importers of SessionMapView (grep src/ + e2e/): none in production. Only test vi.mock calls (session-detail-cta, session-detail-hook-order), comments, and 022 pin. NOT deleted (file kept; tests mock it by path).
- Command: npx vitest run --project unit --maxWorkers=1 --minWorkers=1 src/test/022-ux-a11y.test.tsx -> Tests 13 passed (13)
- Negative control SB-22: re-injected `const [showMap, setShowMap] = useState(false)` -> 1 failed | 1 passed (red); file restored, md5 0bcd09b290157de8a66ae597d24f63c1 matches.
- NOTE: `--maxWorkers=1` alone errors in this vitest; `--minWorkers=1` added.

## SB-05 content-id scroll restore
- Files: src/lib/sessions-scroll-anchor.ts (new), src/test/sessions-scroll-anchor.test.ts (new), src/routes/_tabs.sessions.tsx (capture on pagehide/unmount, restore once via scrollToIndex), src/test/022-ux-a11y.test.tsx (SB-05 source pin).
- Red first: sessions-scroll-anchor.test.ts failed to resolve module (pre-helper).
- Green: npx vitest run ... sessions-scroll-anchor.test.ts 022-ux-a11y.test.tsx guardrail-primary-actions-reachable.test.tsx -> Tests 26 passed (26); final 2 files Tests 20 passed (20).
- Negative control SB-05: `row.start <= offset` -> `<` -> 1 failed | 5 passed (red); restored, md5 a2b64bfb37b98dd8f95c3475d439b82b matches.
- Contract: node scripts/verify-session-core-contract.cjs exit 0 (39 assertions); vitest session-core-contract.test.ts 9 passed.
- git diff --check exit 0. eslint --fix on new files exit 0.
- BLOCKED/UNVERIFIED: real scroll restore in browser not exercised (jsdom/happy-dom cannot measure virtualizer); scrollToIndex behaviour UNVERIFIED — no browser run per lane rules.
- NEXT: coordinator runs tsc + route regen not needed (no new route). Review scroll restore manually at 375px.
