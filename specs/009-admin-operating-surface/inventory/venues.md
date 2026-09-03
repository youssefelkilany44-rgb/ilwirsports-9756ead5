# Spec 009 W0 runtime inventory

Domain: venues
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.mosque-metrics.tsx | /admin/mosque-metrics | A | Mosque & Prayer Metrics / nearest_mosque_load / prayer_context_load; non-empty/no-empty signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/mosque-metrics; console=0; failed=0 |
| admin.venue-coverage-reports.tsx | /admin/venue-coverage-reports | A | Coverage Reports & Seeding Progress / Scheduled reports / Venue seeding progress; empty-state signal; tables=2; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/venue-coverage-reports; console=0; failed=0 |
| admin.venue-coverage.tsx | /admin/venue-coverage | A | Venue Coverage Audit / Coverage by ecosystem / country / city / Explore the network; empty-state signal; tables=1; inputs=4 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/venue-coverage; console=0; failed=0 |
| admin.venue-signals.tsx | /admin/venue-signals | B | Venue Signals / Recent runs / Preview rerank; empty-state signal; tables=2; inputs=4 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/venue-signals; console=0; failed=0 |
| admin.venues.tsx | /admin/venues | A | Venues / Explore the network; non-empty/no-empty signal; tables=1; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control; city probes=no location input rendered | runtime open; final=/admin/venues; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.