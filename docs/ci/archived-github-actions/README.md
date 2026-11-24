# ILWIR GitHub Actions retirement (24 November 2026)

The owner explicitly chose to stop using GitHub Actions due the private-repository runner/billing restriction. All 54 pre-existing YAML workflows are archived in this folder and remain versioned for recovery. They are no longer active under `.github/workflows/`.

## Alternative release process

1. Every branch still runs the installed protected pre-push gate and source review.
2. Run `powershell -ExecutionPolicy Bypass -File scripts/offline-release-check.ps1` on the authorized Windows PC. The script checks repo integrity, TypeScript, migration safety, MCP contracts, and focused Spec 037 regressions. It writes a SHA-scoped JSON receipt under `D:/app/ilwirsports2/_qa`.
3. The Lovable production build, exact imported GitHub main SHA, signed payment sandbox receipt, RLS/database migrations, and authenticated responsive browser acceptance remain **independent release criteria**. A local check is not equivalent to independent hosted CI or customer acceptance.
4. Never forge, disable, or pretend that required GitHub status checks succeeded. If branch protection demands a check, an admin must approve a proper replacement policy or independently run it.
5. Scheduled monitoring formerly hosted on GitHub Actions must use a hosted cron or separately approved external monitor before its coverage is considered restored.

## Archived recurring workflows

`load-20-users`, `mcp-availability-monitor`, `merge-all-lanes`, `rls-audit-cloud`, `seo-audit` and `seo-playwright` included schedules. They must not be called operational after archiving. The existing hosted ILWIR article agent runs separately and should be evaluated independently.

## Future CI choice

For automatic independent builds without GitHub Actions, configure a self-hosted Woodpecker CI or another dedicated CI server with GitHub webhook integration. A self-hosted **GitHub Actions** runner still uses GitHub Actions and is not the owner's chosen replacement. An offline PC gate is the current fallback and will not work when the PC is off.
