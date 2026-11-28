# Spec 028 — Amendment A2: league rails open + standalone toggles + instant sync

Date 2026-10-31 17:49 MYT · Append-only. A2 wins over A1 where they conflict. Nothing earlier deleted.

## Owner words (verbatim)
"flex league and team league can be through duitnow ocr or whatsapp or hitpay so make sure toggle also works form stand alone toggle ok but memeberships and boost xp products not only hitpay and all live and fast sycronised please instant ok backend and frontend ok"

Reading: Flex League + Team League = all 3 rails, each with its own standalone toggle. Memberships + Boost XP = HitPay only (read "not only" as "are only"; see Q6). Every toggle syncs live, instantly, backend + frontend.

## Rules (supersedes A1 §1 rows for leagues)
| Domain | Rails | Control |
|---|---|---|
| Memberships | HitPay only | locked (DB + server + UI) |
| Boost XP (power_up) | HitPay only | locked |
| Flex League entry | HitPay · WhatsApp · DuitNow QR + OCR | standalone domain toggles |
| Team League entry | HitPay · WhatsApp · DuitNow QR + OCR | standalone domain toggles |
| Store products | HitPay · WhatsApp · DuitNow QR + OCR | per-product toggles (A1) |

## Requirements
- **FR-028-108** Flex/Team League: 3 standalone switches each (domain x rail). Effective rail = global rail enabled AND rail ready (M1) AND domain switch ON. Switching one domain never changes another domain, the store, or the global rail.
- **FR-028-109** Memberships + boosts stay HitPay only; `admin_update_domain_rule` refuses manual rails ONLY for `memberships`, `boosts` (`[rail_not_allowed_for_domain]`). A1 FR-100 is SUPERSEDED for flex_league/team_league.
- **FR-028-110** League manual payment: DuitNow proof + OCR or WhatsApp → payment `pending_review` → admin "Approve & Fulfil" (same paid CAS as webhook) → entry/registration activated once (idempotent). Reject → entry stays unpaid with note. Never auto-paid from OCR.
- **FR-028-111 Instant sync** Every switch (global rail, domain cell, product rails, store QR, mode) reaches every open screen ≤ 2 s (p95), backend + frontend:
  - DB: one write via RPC → `sync_public_payment_methods()` refreshes projection rows per domain (`public_payment_methods` gets `domain` + `rails` jsonb, or a per-domain view; verify in T100) in the same transaction.
  - Realtime: `public_payment_methods` and `products` (payment_rails) in `supabase_realtime` publication; channel `rails:public` → TanStack `invalidateQueries(['payment-methods', domain])` + product query.
  - Admin: optimistic switch, rollback + toast on error, Realtime echo confirms ("Live ✓").
  - Fallback (owner amendment R101, 2026-11-28): no fixed 15 s payment-configuration polling. Refetch on channel error/rejoin, online and window focus; preserve server authorization on every mutation. An offline/disconnected client cannot guarantee instant delivery until reconnect. R102 extends this to payment administration telemetry, recovery and transaction queries; unrelated session polling is unchanged.
  - No stale cache: payment-methods server fn/route `Cache-Control: no-store`; no SSR cache of rails.
  - Server is final truth: create-payment re-resolves rails; stale UI → `[rail_not_ready]` toast + auto refresh of tiles.

## M4 changes (edit the M4 file in Phase B; still NOT applied now)
```sql
update public.hitpay_settings set domain_rules = coalesce(domain_rules,'{}'::jsonb) || jsonb_build_object(
  'memberships', '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
  'boosts',      '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
  'flex_league', coalesce(domain_rules->'flex_league','{"hitpay":true,"duitnow":true,"whatsapp":true}'::jsonb),
  'team_league', coalesce(domain_rules->'team_league','{"hitpay":true,"duitnow":true,"whatsapp":true}'::jsonb)),
  updated_at = now();
-- admin_update_domain_rule guard: if p_domain in ('memberships','boosts') and p_rail <> 'hitpay' and p_enabled then raise 'rail_not_allowed_for_domain'
-- realtime: alter publication supabase_realtime add table public.public_payment_methods (if not member); products already/verify.
```

## Decisions
- D8 narrowed: lock = memberships + boosts only.
- D9 now applies to memberships only (flex manual payments are valid again).
- D14 League spot during `pending_review` is held 24 h, then released if not approved (Q7).

## Click paths
- CP14 Admin turns Team League WhatsApp OFF → league entry page open on a phone drops the WhatsApp tile ≤ 2 s, no reload. ON again → back ≤ 2 s. Store + Flex unchanged.
- CP15 Flex entry via DuitNow QR + OCR → In review → Approve & Fulfil → entry active, roster updates live.
- CP16 Membership + boost checkout still HitPay only with all manual rails ON.

## Questions (defaults apply)
- Q6 "memberships and boost xp products not only hitpay": default = HitPay ONLY. If you meant they also get all 3 rails, delete nothing: flip D8 to "no lock" and remove the RPC guard in T112.
- Q7 Hold the league spot 24 h while in review? (default yes)
