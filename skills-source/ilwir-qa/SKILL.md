# ILWIR QA

Use focused tests for changed boundaries, then the relevant full gate. Add positive controls before
negative absence checks. Measure the real UI at 375px and larger only when the task includes UI.
Classify results as `PASS`, `FAIL`, `SKIPPED`, `BLOCKED_EXTERNAL`, or `NOT_PROVEN`; a green local
test is not a deployed or provider proof.
