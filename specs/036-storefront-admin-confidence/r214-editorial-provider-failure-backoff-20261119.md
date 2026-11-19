# Spec036 R214 — Editorial provider failure circuit breaker (2026-11-19)

## Production evidence
R213 deployed to the custom domain as `psr2.e316718b-a9d0-4702-9924-c092bc94e077.*`.
Before that release, editorial `article_agent_runs` on MY date 2026-11-19
contained `Editorial response invalid JSON`, an aborted timeout, another
invalid JSON, a quality skip and one successful source-backed publication.
This history does **not** demonstrate that the new R213 parser is failing;
the next R213 production tick must be evaluated separately.

## R214 change
The autonomous hub publisher now reads recent provider receipts before
claiming a new daily AI slot. Two consecutive actual provider failures in
a rolling three-hour window trigger a temporary `provider_unavailable`
result with a categorical blocker. A completed or quality-skipped run
interrupts the streak. A missing/failed receipt read fails closed without
consuming AI credits. Time expiry automatically re-opens the lane;
there is no admin switch, scheduled migration, or extra paid retry.

Product generation and hero maintenance stay independent. No human-authored
or manually locked article can be changed by this policy. CMS readiness,
source restrictions, compare-and-swap ownership, reviewed citations and
daily spend ceilings remain enforced. The circuit breaker cannot guarantee
provider uptime, article publishing, rankings, Google indexing or citations.

## Acceptance
- Pure policy unit coverage for consecutive failures, mixed outcomes,
  provider-only errors, time expiry and malformed timestamps.
- Verify the health read comes before the daily claim and no new upsert.
- Typecheck, existing R209/R211/R212 regression and full pre-push guard.
- Release only after local gates pass; verify exact Lovable deployment ID
  and fresh CMS job receipts on production after publish.
- Do not invoke the gateway manually or spend credits on QA probes.
