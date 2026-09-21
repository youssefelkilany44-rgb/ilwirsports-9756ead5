# Skill Manifest

Curated skill count: 28 external/upstream skills under `agent-context/skills/`, plus existing repo-local skills under `.claude/skills/`.

## Spec (8)
`spec-kit`, `spec-clarify`, `spec-plan`, `spec-checklist`, `spec-tasks`, `spec-analyze`, `spec-implement`, `spec-converge`

## Code / Data / Testing (7)
`security-review`, `database-migrations`, `postgres-patterns`, `react-patterns`, `react-testing`, `e2e-testing`, `webapp-testing`

## Quality / UI (6)
`accessibility`, `better-accessibility`, `testing-accessibility-auditor`, `react-performance`, `testing-performance-benchmarker`, `ui-ux-pro-max`

## Mobile (4)
`engineering-mobile-app-builder`, `engineering-mobile-release-engineer`, `android-clean-architecture`, `apple-design`

## Commerce / Operations (3)
`engineering-payments-billing-engineer`, `unified-notifications-ops`, `email-ops`

## Existing repo-local skills
`hitpay`, `ilwir-admin-orders`, `ilwir-product-media-standard`, `ilwir-product-importer`, `ilwir-session-broadcaster`, `testsprite-onboard`, `testsprite-verify`

## Sanitization

Excluded all `skills-archive/**` backup copies; credential/config files; `.env`; tokens; cookies; private keys; binary media. The source ZIP itself is not copied or tracked.

ROTATION_REQUIRED (path only):
- `skills/tokenlayer-gpt5-sol/api_keys.json`
- `skills/custom-api-router/config.json`
