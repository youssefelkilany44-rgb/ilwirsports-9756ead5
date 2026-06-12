# ILWIR pre-publish checklist

Before publishing:

1. Run `bun install --frozen-lockfile`.
2. Run `node scripts/check-tanstack-versions.mjs` and confirm all direct `@tanstack/*` pins match installed/lockfile versions.
3. Run `bun run build` and confirm `/api/public/debug-runtime` returns `ok: true` in local preview.
4. Run `bunx playwright test e2e/serverfn-smoke.spec.ts e2e/profile-serverfn-smoke.spec.ts --project=chromium` when E2E credentials are available.
5. Publish/update the site.

After publishing:

1. Run `node scripts/verify-published-tanstack-runtime.mjs https://ilwirsports.lovable.app`.
2. Confirm the deployed `@tanstack/react-start` version equals the package pin and critical profile server-fn probes are healthy.
3. Open `/profile` with a real account and confirm retry/error UI does not appear.