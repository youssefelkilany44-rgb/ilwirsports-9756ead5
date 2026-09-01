# Specification Quality Checklist: MCP & Staff Operations

**Purpose**: Validate specification completeness and quality before planning
**Created**: 2026-09-01
**Feature**: [spec.md](../spec.md)

## Content Quality

- [x] No implementation details (languages, frameworks, APIs)
- [x] Focused on user value and business needs
- [x] Written for non-technical stakeholders
- [x] All mandatory sections completed

## Requirement Completeness

- [x] No [NEEDS CLARIFICATION] markers remain
- [x] Requirements are testable and unambiguous
- [x] Success criteria are measurable
- [x] Success criteria are technology-agnostic
- [x] All acceptance scenarios are defined
- [x] Edge cases are identified
- [x] Scope is clearly bounded
- [x] Dependencies and assumptions identified

## Feature Readiness

- [x] All functional requirements have clear acceptance criteria
- [x] User scenarios cover primary flows
- [x] Feature meets measurable outcomes defined in Success Criteria
- [x] No implementation details leak into specification

## Evidence discipline (ILWIR constitution v1.2.0)

- [x] Every audit claim in §2 cites a file and line
- [x] Unverifiable claims are marked UNVERIFIED rather than asserted (§2.3 U1, U2)
- [x] Owner-gated actions are separated from implementable ones (§7)
- [x] The four-score taxonomy is stated as a binding constraint (§3)
- [x] Deferred work names what it is waiting on, not just that it is deferred (§6)

## Notes

Two findings in §2.3 are genuinely unprovable from this workspace and must stay
open rather than be guessed:

- **U1** decides whether `super_admin` is locked out of 25 admin tools. `has_role`
  has no `CREATE` in `supabase/migrations/`; it was created outside the repository.
- **U2** is a real privilege widening (`anon` may execute `has_role`) that appears
  incidental to a store repair migration.

One finding, **B1**, is a live user-facing falsehood and is the recommended MVP:
`get_my_progress` reports `xp_total: 0` to every player because it selects a column
that does not exist and discards the resulting error.
