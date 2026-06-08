# Required Status Check — `secdef-audit`

The `secdef-audit` job in [`.github/workflows/secdef-audit.yml`](../../.github/workflows/secdef-audit.yml)
MUST be configured as a **required status check** on the protected branches
(`main`, and any release branch) so a PR cannot merge while SECDEF reachability,
SECDEF grants, storage RLS, or storage edge-case audits are failing.

## One-time setup (repo admin)

GitHub → **Settings → Branches → Branch protection rules**:

1. Pattern: `main` (repeat for any other protected branch).
2. Enable **Require status checks to pass before merging**.
3. Enable **Require branches to be up to date before merging**.
4. Search and add the status check named **`secdef-audit`** (the job id).
5. Save.

Equivalent via `gh` CLI:

```bash
gh api -X PUT repos/:owner/:repo/branches/main/protection \
  -F required_status_checks.strict=true \
  -F required_status_checks.contexts[]='secdef-audit' \
  -F enforce_admins=true \
  -F required_pull_request_reviews.required_approving_review_count=1 \
  -F restrictions=
```

## Artifacts the run produces

Every run (pass or fail) uploads `secdef-audit` artifact containing:

- `secdef-head.txt` — reachability snapshot for the PR head
- `secdef-base.txt` — reachability snapshot for the merge base
- `secdef-grants.txt` — output of `tests/security/security-definer-grants.sql`
- `storage-policies.txt` — output of `tests/security/storage-policies.sql`
- `storage-edge.txt` — output of `tests/security/storage-edge-cases.sql`

The PR's **Checks → secdef-audit → Summary** also renders the reachability
diff vs base and the tail of each regression run inline.

## Local pre-push verification

Run the exact same suite before pushing:

```bash
npm run audit:secdef
# or directly
bash scripts/audit-secdef-local.sh
```

Requires `PGHOST` / `PGPORT` / `PGDATABASE` / `PGUSER` / `PGPASSWORD` for the
target database (use a non-production branch). Reports are written to
`/tmp/secdef-local/`.

Linked from [`audit/REPORT.md`](../../audit/REPORT.md).
