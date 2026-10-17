# Requirements-Quality Checklist: Spec 021 v2 — security, money, i18n, a11y, 375px, SSR, privacy

**Purpose**: Unit tests for the requirements text in spec.md / plan.md. They do not test the implementation.
**Created**: 2026-10-17 · **Audience**: Phase C reviewer · **Depth**: release gate
**Ownership**: `[x]` means a reviewer has judged the requirement adequately specified. It never means the work is implemented.
Items are generated unchecked, and `/speckit-implement` reads this file without modifying it.

## Security & authority
- [ ] CHK001 Is the exact set of roles that gain admin authority stated, along with the roles that must not? [Clarity, Spec FR-011/FR-014]
- [ ] CHK002 Are "signature, security mode, search_path and net grants unchanged" stated as measurable invariants of the role check? [Measurability, Spec FR-011]
- [ ] CHK003 Is behaviour defined when a role read fails (unknown vs denied)? [Edge Case, Spec FR-012]
- [ ] CHK004 Is re-authorization required at both preview disclosure and every side effect, including when a role is revoked between them? [Coverage, Spec FR-030]
- [ ] CHK005 Is the classification rule (gate vs recipient lookup) for the 15 known `.eq("role","admin")` sites defined? [Completeness, Plan §5]
- [ ] CHK006 Are the contact-field exclusions for the journey enumerated, not just named "PII"? [Clarity, Spec FR-019, data-model JourneyEvent]

## Money & catalogue truth
- [ ] CHK007 Is the failure condition for paid tiers specific enough that a NULL plan ID with a valid ad-hoc rail is unambiguously allowed? [Clarity, Spec FR-032]
- [ ] CHK008 Is "has order history" defined over all variants, all statuses, and active and archived variants alike? [Completeness, Spec FR-021]
- [ ] CHK009 Are the concurrency outcomes of delete vs order creation specified for both orderings? [Coverage, Spec Edge Cases]
- [ ] CHK010 Is "exactly one audit per actual change" defined for no-op, retry and stale confirm? [Clarity, Spec FR-030]
- [ ] CHK011 Is every public reader that must exclude QA products listed (catalogue, PDP, reviews, search, sitemap, feeds, JSON-LD)? [Completeness, Spec FR-007]
- [ ] CHK012 Are price claims tied to last evidence, with a runtime re-verification rule? [Consistency, Spec FR-044]
- [ ] CHK013 Is the boost "active" condition tied to an authoritative record rather than client state? [Clarity, Spec FR-045]

## SSR & i18n
- [ ] CHK014 Is locale precedence fully ordered, with an invalid or unsupported value handled at each step? [Completeness, Spec FR-040]
- [ ] CHK015 Is "no cross-request leak" quantified (request count, locale mix)? [Measurability, SC-004]
- [ ] CHK016 Are all 7 locales named so that every new string has a key obligation? [Completeness, data-model RequestLocale]
- [ ] CHK017 Is removal of the singleton stated without a compatibility exception? [Consistency, Spec FR-001]

## Privacy & worship
- [ ] CHK018 Does "no analytics of any kind" explicitly include global page events and server-side writes? [Clarity, Spec FR-042]
- [ ] CHK019 Is the ad/pixel deny-list of route classes enumerated? [Completeness, Spec FR-041, Plan §3]
- [ ] CHK020 Is the out-of-scope cross-user aggregate recorded as a blocker with an owner decision, rather than silently omitted? [Traceability, OD-5]

## Accessibility & 375 px
- [ ] CHK021 Are the six UI states (loading, empty, error, restricted, success, offline) required for each changed surface? [Coverage, Spec FR-017/FR-046]
- [ ] CHK022 Are target size (≥44 px), visible-label accessible name, focus retention and polite status announcements specified for the new radius actions? [Completeness, Spec FR-008, PRD 03 §8]
- [ ] CHK023 Are RTL mirroring, light/dark AA contrast and reduced motion stated for changed UI? [Coverage, Constitution XIV]

## Measurability & honesty
- [ ] CHK024 Can SC-001..SC-013 each be verified without reading the source code? [Measurability]
- [ ] CHK025 Is each owner decision OD-1..OD-10 paired with a safe default so implementation is not blocked? [Dependencies, Spec Clarifications]
- [ ] CHK026 Does every deferred PRD FR have a named follow-up and a reason? [Traceability, Spec Deferred register]
- [ ] CHK027 Are Phase D BLOCKED vs FAIL rules defined for missing auth state and for an unmatched SHA? [Clarity, Spec Assumptions, FR-033]

## Notes
- A Phase C reviewer marks items. A reviewer may ask an agent to help evaluate them.
- The built-in `checklists/requirements.md` remains the spec-quality checklist that `/speckit-specify` and `/speckit-clarify` maintain.
