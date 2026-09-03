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