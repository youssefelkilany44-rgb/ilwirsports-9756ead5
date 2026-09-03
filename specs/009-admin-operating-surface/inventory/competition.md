# Spec 009 W0 runtime inventory

Domain: competition
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.competitions-queue.tsx | /admin/competitions-queue | A | Competition review queue / Explore the network; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/competitions-queue; console=0; failed=0 |
| admin.competitions.tsx | /admin/competitions | B | Competitions ops / Draft leagues · publish / Dispute queue; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/competitions; console=0; failed=0 |
| admin.flex-disputes.$matchId.tsx | /admin/flex-disputes/__a3_missing__ | B | Something went wrong / Explore the network; non-empty/no-empty signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/flex-disputes/__a3_missing__; console=2; failed=0 |
| admin.leagues.$leagueId.tsx | /admin/leagues/__a3_missing__ | B | Admin console / Explore the network; non-empty/no-empty signal; tables=0; inputs=2 | Sign in / Continue with Google / Hide playbook pill | runtime open; final=/admin/login; console=0; failed=0 |
| admin.leagues.index.tsx | /admin/leagues/ | B | Leagues / Explore the network; non-empty/no-empty signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/leagues; console=1; failed=1 |
| admin.leagues.tsx | /admin/leagues | A | Leagues / Explore the network; non-empty/no-empty signal; tables=1; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/leagues; console=0; failed=0 |
| admin.mvp.tsx | /admin/mvp | A | MVP Decision Log / Explore the network; empty-state signal; tables=0; inputs=8 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/mvp; console=0; failed=0 |
| admin.organizers.tsx | /admin/organizers | A | Organizer applications / Explore the network; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/organizers; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.