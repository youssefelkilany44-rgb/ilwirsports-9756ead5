# Spec 028 — Requirements quality checklist

| Check | Result |
|---|---|
| Every owner ask in OWNER_INPUT maps to ≥1 FR | PASS (see analyze.md §Coverage) |
| Every FR has severity + source | PASS |
| Every FR maps to ≥1 task | PASS |
| No invented columns/tables (all mapped to live schema or metadata) | PASS |
| No enum changes | PASS |
| Money truth server-side only | PASS (FR-013/014/017) |
| Owner gates explicit and not assigned to agents | PASS |
| Zero-test rule reconciled (D1) | PASS |
| Evidence class required per task | PASS |
| Mobile 375 px + reduced motion in every UI task | PASS |
| Vocabulary rules (Honours, clubs, display_name, features) | PASS |
| Ambiguities have a default decision (D1–D7) | PASS |
| Unknowns resolved inside tasks via named queries, not guesses | PASS |
