# Release Doctrine

1. Use current Spec 014; do not create another spec.
2. Implement executable P0 work; external/provider/device gates stay explicit and do not stop independent work.
3. Payments remain HitPay SANDBOX until full provider proof and owner approval.
4. Run production migrations only by explicit owner action after ephemeral PostgreSQL forward/rerun/failure testing.
5. One candidate SHA: reconcile latest main deliberately, no force push, no history rewrite.
6. Publish exact candidate SHA, then verify deployed version separately.
7. Deployed acceptance includes mobile widths 320/360/375/390/430/768/desktop, accessibility, reduced motion, error/empty/loading/retry/offline states.
8. CI counts only when jobs execute real steps; phantom runner failures are not code evidence.
9. `/spec-converge` is the final append-only gap check after implementation, never a substitute for reading diffs and runtime evidence.
