# Quickstart 015 — how to prove it works

Worktree `D:/app/ilwirsports2/_codex_work/phase-c-0929`. Node: `/d/node/node.exe`.

## Local gates
```bash
node node_modules/typescript/bin/tsc --noEmit -p .
node node_modules/vitest/vitest.mjs run src/test/015-*.test.ts*        # new suites
node node_modules/vitest/vitest.mjs run src/test                        # full (background, compare against known pre-existing failures in plan §1)
for s in scripts/verify-*-migration.cjs scripts/verify-session-core-contract.cjs; do node $s || echo FAIL $s; done
cp public/version.json /tmp/v.json && node node_modules/vite/bin/vite.js build; cp /tmp/v.json public/version.json
git diff --check
```

## Live acceptance (after Phase C applies migrations and owner Publishes)
1. **Free digital (signed out):** admin creates draft → attach PDF → price Free → publish → incognito PDP "Get it free" → email → library link → download works; second claim same email → same entitlement; URL expires after 10 min.
2. **Paid digital:** member buys in SANDBOX → before webhook: library empty → after webhook: download → refund in admin → download returns 410.
3. **Free physical:** stock 2; three accounts claim → third gets "Out of stock"; HitPay never called (network log).
4. **MCP:** from a connected client run `store_create_product_draft` → `store_publish_product_with_confirmation` (preview → confirm) → product visible in `/store`.
5. **Session attendance:** two phones at a court: Accepted. Screenshot sent to a third phone 5+ km away: Rejected. Location denied: Needs review → host confirms.
6. **Flex:** opponent scans issuer's rotating code → both attended once; reuse → rejected.
7. **Season end:** staff closes a Flex season with ≥ 8 players → qualifier tournament created, notifications queued.
8. **UX matrix:** 320/375/430/768/1440 — no overlap, splash absent on store/membership/competition, sticky bar ≤ 80 px, no fabricated badges.
9. **Remote SHA:** `git ls-remote origin refs/heads/main` == Lovable `latest_commit_sha`.
