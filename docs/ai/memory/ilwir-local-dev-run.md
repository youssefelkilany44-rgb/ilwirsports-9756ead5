---
name: ilwir-local-dev-run
description: How to run the ILWIR Sports Lovable export locally on Windows for live UI preview
metadata: 
  node_type: memory
  type: project
  originSessionId: f2b8569e-d756-4fe9-9657-c7cdb713ecf3
---

ILWIR Sports latest source lives at `C:\Users\joo\Downloads\New folder\lovable-latest` (extracted from a Lovable zip export, e.g. lovable-30f83fcd.zip). Stack: TanStack Start (React 19, SSR) + Vite 7, Tailwind v4 + shadcn/Radix, Supabase backend, Cloudflare deploy, Capacitor 8 for iOS/Android. Backend is **Lovable Cloud** (managed Supabase, project `mvsmlwgemeyhdeaecimf`).

To run locally on Windows:
- `npm install --legacy-peer-deps` (npm trips on the `nitro` beta peer dep; project normally uses bun, which is lenient).
- `npm install yaml --legacy-peer-deps` (missing from the export; `src/routes/api/public/seo-dispatch.ts` imports it and SSR returns 500 without it).
- Start with `npx vite dev`, NOT `npm run dev` — the `predev` hook runs `bash scripts/regen-repo-info.sh` which Windows cmd can't execute (it's marked optional with `|| true`).
- Dev server is forced to **port 8080** (strictPort) by `@lovable.dev/vite-tanstack-config`.
- First request triggers a ~50s SSR compile; warm it with a long-timeout HTTP request, then screenshot via preview tools.

`SUPABASE_SERVICE_ROLE_KEY` is NOT in the `.env` export and is NOT in Lovable's user Secrets panel — Lovable Cloud injects it server-side automatically. Without it, `useIsAdmin` ([client.server.ts](lovable-latest/src/integrations/supabase/client.server.ts)) and server email routes throw "Missing… SUPABASE_SERVICE_ROLE_KEY. Connect Supabase in Lovable Cloud", but the rest of the app/UI renders fine. Fixed `.env` not being gitignored (added `.env`/`.env.*`) and left a labeled placeholder line.

Project is already connected to GitHub (`GITHUB_REPO` + `GITHUB_TOKEN` secrets exist in Lovable Cloud, created Jun 9 2026) — so the local-edit → push → Lovable auto-deploy loop is viable to replace copy-pasting prompts. Other secrets: HitPay (payments), Firebase (push/FCM + VAPID), Google Search Console, RLS_AUDIT_TOKEN. See [[ilwir-sports-project]].
