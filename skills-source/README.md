# ILWIR Skills Source

These are small, repository-owned workflow packages for ILWIR work. They are clean source files,
not copied agent caches or a general-purpose skills dump.

| Package | Load when | Supporting docs |
|---|---|---|
| `ilwir-release-convergence` | release checkpoints, branch hygiene, evidence, and owner gates | `AGENTS.md`, `AGENT_RESUME_GUIDE.md`, `HANDOFF.md`, `docs/ai/RELEASE_STATE.md` |
| `ilwir-qa` | user-journey, runtime, responsive, accessibility, and negative-control verification | `docs/ai/QA_RELEASE_MATRIX.md`, `reports/release-convergence-0910/status-matrix.md` |
| `ilwir-membership-conversion` | membership tiers, entitlement truth, pricing, and conversion copy | `docs/ai/MEMBERSHIP_AND_CONVERSION.md`, `docs/ai/marketing/ILWIR_MARKETING_BRAIN.md`, `docs/ai/memory/ilwir-tier-enforcement-gap.md` |

Load only the package relevant to the task. Backend/release work should start with the release
docs; marketing and conversion work may load the full canonical marketing brain. None of these
packages authorizes production SQL, provider calls, Lovable Publish, or claims that Git equals
deployed state.
