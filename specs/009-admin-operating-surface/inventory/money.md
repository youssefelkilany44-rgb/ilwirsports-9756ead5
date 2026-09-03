# Spec 009 W0 runtime inventory

Domain: money
SHA: d2b1d7a46

| Route file | Opened route | Class | What renders | Controls | Runtime evidence |
|---|---|---|---|---|---|
| admin.orders_.$id.slip.tsx | /admin/orders_/__a3_missing__/slip | B | Explore the network; non-empty/no-empty signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/orders_/__a3_missing__/slip; console=0; failed=0 |
| admin.orders.$id.tsx | /admin/orders/__a3_missing__ | A | Orders / Explore the network; empty-state signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/orders/__a3_missing__; console=0; failed=0 |
| admin.orders.tsx | /admin/orders | A | Orders / Explore the network; empty-state signal; tables=0; inputs=2 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/orders; console=0; failed=0 |
| admin.payments-health.tsx | /admin/payments-health | A | Payments health / Event buckets / Recent events; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/payments-health; console=0; failed=0 |
| admin.payments.tsx | /admin/payments | A | Pending receipts / Explore the network; non-empty/no-empty signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/payments; console=0; failed=0 |
| admin.payouts.tsx | /admin/payouts | A | Payouts queue / Explore the network; empty-state signal; tables=0; inputs=1 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/payouts; console=0; failed=0 |
| admin.shipping.tsx | /admin/shipping | A | Shipping rates / Add / update rate / Explore the network; non-empty/no-empty signal; tables=0; inputs=6 | Pin Dashboard / Pin Analytics / Pin Join Funnel / Pin Performance / Pin Monitoring / Pin Feature Control | runtime open; final=/admin/shipping; console=0; failed=0 |

A means no B/C/D runtime failure signal in this breadth pass; it may be empty or populated. Dynamic detail routes were opened with a deliberately absent identifier and are never presented as a successful data-read claim.