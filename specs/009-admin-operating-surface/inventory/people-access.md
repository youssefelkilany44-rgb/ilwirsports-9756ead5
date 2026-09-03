# Spec 009 W0 runtime inventory

Domain: people-access
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.authorization-outcomes.tsx | /admin/authorization-outcomes | B | Admin unavailable / Explore the network; non-empty/no-empty signal; tables=0; inputs=0 | Hide playbook pill | runtime open; final=/admin/authorization-outcomes; console=2; failed=1 |
| admin.dm-security.tsx | /admin/dm-security | A | DM & Realtime Security / dm-media rejection feed (0) / Simulate dm-media upload/read; empty-state signal; tables=0; inputs=3 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/dm-security; console=0; failed=0 |
| admin.invite-analytics.tsx | /admin/invite-analytics | A | Invite Share Analytics / Explore the network; empty-state signal; tables=1; inputs=5 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/invite-analytics; console=0; failed=0 |
| admin.invite-tokens.tsx | /admin/invite-tokens | A | Invite token health / 14-day flow / Recent invites; empty-state signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/invite-tokens; console=0; failed=0 |
| admin.invite.$token.tsx | /admin/invite/__a3_missing__ | A | Admin invite / Explore the network; non-empty/no-empty signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/invite/__a3_missing__; console=0; failed=0 |
| admin.memberships.tsx | /admin/memberships | A | Memberships / Pending DuitNow receipts / Explore the network; empty-state signal; tables=1; inputs=7 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/memberships; console=0; failed=0 |
| admin.permissions-test.tsx | /admin/permissions-test | A | Permissions Self-Test / Side-by-side comparison / Explore the network; empty-state signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/permissions-test; console=0; failed=0 |
| admin.roles.tsx | /admin/roles | A | Admin role management / Invite new admin / Pending invites; empty-state signal; tables=2; inputs=3 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/roles; console=0; failed=0 |
| admin.users.tsx | /admin/users | A | Player Command Center / Explore the network; empty-state signal; tables=1; inputs=32 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/users; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.