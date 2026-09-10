# ILWIR Project Context

ILWIR SPORTS is a mobile-first football and community platform with sessions, clubs, leagues,
tournaments, membership tiers, store commerce, notifications, and SEO content.

The repository uses TanStack Start/React, Supabase Auth/Postgres/RLS/RPC, Cloudflare deployment,
Capacitor, HitPay for platform payments, and server-side email/FCM integrations. The app is
organized around the existing specs `001` through `011`; read the relevant spec before changing a
boundary.

Current release work is the feature branch `codex/commerce-kernel-convergence-0910`. This packet
converges payment evidence, membership webhook outcomes, idempotency reporting, and signed-action
consumption. It does not certify deployment, production SQL, HitPay traffic, Lovable Publish, or
TestSprite on this SHA.

Locked principles: preserve RLS and least privilege, keep HitPay sandbox until explicitly changed,
never expose secrets or PII, keep membership distinct from competition entry fees, and never claim
that source or Git synchronization proves a live feature.
