---
name: ilwir-sports-buyer
description: Public buyer-agent skill for discovering ILWIR SPORTS catalog and authorized hosted checkout.
version: 1.0.0
---
# ILWIR SPORTS — Buyer agent
This document is public guidance, **not** credentials, a merchant integration or an authorization grant.

## Discover the current public capability
1. Read `https://ilwirsports.app/.well-known/ucp` and negotiate only advertised UCP versions and endpoints. A published profile can be absent until Agent 5 deploys it.
2. Use public product search/detail tools in the **separate buyer** `/api/ucp/mcp` transport when actually available. Do not call merchant `/mcp` administrative tools.
3. Confirm real product kind, variant, print/name/number, quantity, stock/preorder policy and supported destination. Use the **server-authoritative** quote and refuse unsupported items/rails.
4. Distinguish guest cart token from signed-in customer identity. Never provide `user_id` as identity or inspect another customer's orders.
5. For payment, follow the returned **HitPay-hosted** redirect only after the buyer confirms the price and final cart. Do not collect card numbers or call raw payment APIs from a model.
6. Browser success redirects are not payment receipts. Wait for signed provider verification and the official order-status endpoint. Display pending, failed, cancelled, paid, refunded and sandbox separately.
7. For retry after timeout, inspect the previous operation and idempotency receipt first; never generate duplicate payment requests.

## Safety
Keep consumer contact and address private, do not invent shipping rates or discounts, and never claim collected live revenue from an order subtotal. For unsupported UCP clients, use the ordinary public ILWIR SPORTS storefront instead of silently altering transport.
