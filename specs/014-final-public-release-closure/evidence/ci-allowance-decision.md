# CI allowance decision for PR #15

Observed 2026-09-26, read-only. GitHub PR #15 at `e65c6c47` labels its tab
`Checks (44)`; the suite rows include multi-job and duplicate push/PR triggers.
This is not a measured billable-job count. Prior
job `36186700048/108241660785` failed before a runner started; the GitHub
billing UI showed 2,000/2,000 included Actions minutes, 0.5/0.5 GB storage,
and an Actions budget of $0 with Stop usage on. Its annotation names either
recent payment failure OR a spending limit. Payment failure is **not proven**.
The connector cannot read check runs (403), but the signed-in GitHub UI shows
the suites. No workflow rerun or billing change was made.

Repository Settings now shows **no classic branch protection and no ruleset**.
Therefore GitHub currently does not enforce a passing check before merge.
That is a missing safety gate, not a reason to call the candidate CI-green.

## Owner choices (choose one)

**A. Capped paid pilot, recommended if release cannot wait for allowance reset.**
Approve changing the *existing blocking* Actions product budget from $0 to
**$5 USD for this billing cycle**, with Stop usage retained and threshold alerts
enabled, after the owner verifies a valid payment method and checks for any
other applicable $0 Stop usage budgets. Do not add an overlapping $5 budget
while the $0 one still blocks. Hold other pushes/agent runs, then allow one
PR15 CI wave; read actual startup annotations and job outcomes, fix only real
failures, and seek a new explicit decision before spending beyond this pilot.
This is a proposed allowance, **not approval**; no setting has changed.

Cost basis: current GitHub rate for standard Ubuntu 2-core jobs is **$0.006
per billable minute** beyond allowance; $5 corresponds to about 833 such
minutes before artifact-storage and other usage. A purely illustrative 44
Linux jobs averaging 5 minutes cost $1.32; averaging 15 minutes cost $3.96.
Real cost can be higher: suites may have multiple jobs, pushes and PRs can
duplicate runs, some jobs use other runners, and stored artifacts accrue
separately ($0.25/GB-month beyond allowance). GitHub's Stop usage budget is
not an absolute guarantee against small overrun in its first cycle. This is
**not** a forecast that all displayed checks will finish within $5. Stop and review
actual consumption and failures after one wave; do not auto-rerun all.

**B. No paid allowance.** Keep the $0 Stop usage budget, wait for the account's
displayed next allowance reset (the old alert suggested October 1; refresh
the live billing date before relying on it), and preserve the existing local
source tests/typecheck/build/PG17 evidence. An owner could manually review
and merge because no branch protection/ruleset is configured, but that would
**not** replace remote CI execution or runtime/provider proof; this packet
does not recommend calling such a merge release-ready. Do not delete
artifacts or weaken workflows just to make a red badge disappear.

Either choice is independent of the managed Auth/PostgreSQL recovery, target
schema/backup preflight, exact SQL/main rollout approval and SANDBOX
post-Publish acceptance. Paid CI cannot cure the Cloud outage. GitHub source:
https://docs.github.com/en/billing/concepts/product-billing/github-actions
and https://docs.github.com/en/billing/how-tos/set-up-budgets .

Decision state: **OWNER_PENDING**. No payment-method change, budget change,
rerun, required-check modification or merge authorized by this proposal.
