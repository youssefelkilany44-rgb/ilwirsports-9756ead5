# S-Z30 r16 recheck (14017de8b + A3 commits)

Date: 2026-09-06. Re-ran against the r16 base after A2 r15/r16 webhook+admin work.

- `getMailDomainStats` (`src/lib/email/dual-domain-health.functions.ts`):
  still zero role-check tokens on the new base (grep for
  roles/assertStaff/STAFF/requireAdmin/has_role/admin returns nothing).
  FINDING STANDS — for A2.
- Live counts re-probed: admin_audit_log member 0 / admin 2247 (was 2241 —
  6 new rows, flip control intact); analytics 769/1444; send_log 0/218;
  suppressed 0/3; roles 1/54. Posture unchanged.
- 25-row mechanism table from S-Z30-denied-side-25.md carries over; no route
  in the set was renamed in the r15/r16 merges (map re-run resolves the same
  libs).
