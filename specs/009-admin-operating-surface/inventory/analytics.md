# Inventory: Admin Analytics Surface (009 T025)

## Truth Verification: Real Supabase Telemetry (Not Fabricated)

**Verification Date:** 2026-09-03  
**Lane:** Agent 2 (Admin Lane)  
**Status:** Documented & Verified on Screen

### Context
`src/routes/admin.analytics.tsx` displays onboarding funnel drop-offs, user accounts truth cards, and sport selection telemetry. The surface was previously perceived by operators as "fake" or "fabricated" when all metrics read zero.

### Facts & Evidence
1. **Zero Synthetic Numbers:** The code contains zero instances of `Math.random()`, zero mock constants, and zero hardcoded fake cohort arrays.
2. **15 Real Database Reads:** The surface executes 15 distinct Supabase queries across live PostgreSQL tables:
   - `profiles.created_at`
   - `profiles.onboarded`
   - `analytics_events` (filtered by event names: `onboarding_step_viewed`, `onboarding_step_completed`, `onboarding_completed`)
   - `sessions` / `clubs` count metrics
   - `auth.users` through server functions (`getAdminAccountsTruth`, `getOnboardingFunnelHealth`)
3. **Class A Surface:** When zero events exist in the selected date window, this is an honest **Class A empty state** (no traffic yet in the selected range). It is NOT broken and NOT fabricated.
4. **On-Screen Transparency:** An explicit empty state banner rendered directly in `admin.analytics.tsx` informs the operator:
   *"No onboarding events recorded in this date range. Real telemetry active (15 Supabase queries, zero synthetic data). Data appears here once users complete onboarding."*

---

## Verification-lane record (merged 2026-09-03)

# Spec 009 W0 runtime inventory

Domain: analytics
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.ai-calls.tsx | /admin/ai-calls | A | AI Confirm Calls / Explore the network; empty-state signal; tables=2; inputs=33 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/ai-calls; console=0; failed=0 |
| admin.analytics.tsx | /admin/analytics | A | Truth cards — real profile data / Behavioral Telemetry / Onboarding Funnel; empty-state signal; tables=2; inputs=10 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/analytics; console=0; failed=0 |
| admin.funnel.tsx | /admin/funnel | A | Join Funnel / All / Free flow; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/funnel; console=0; failed=0 |
| admin.permission-denied-analytics.tsx | /admin/permission-denied-analytics | A | Permission-Denied Analytics / Explore the network; empty-state signal; tables=1; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/permission-denied-analytics; console=0; failed=0 |
| admin.reports.tsx | /admin/reports | A | Reports / Explore the network; empty-state signal; tables=1; inputs=3 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/reports; console=0; failed=0 |
| admin.xp-audit.tsx | /admin/xp-audit | A | XP audit / Explore the network; non-empty/no-empty signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/xp-audit; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.
