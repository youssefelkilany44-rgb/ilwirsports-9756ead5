# T100 — Amendment A1 & A2 Payment Rails Evidence (`SOURCE` + `REAL_DB` Read-Only)

- **Timestamp**: `2026-10-31T18:33:00+08:00`
- **Agent**: `gemini4argon-20261031-1818-a8f2`
- **Evidence Class**: `REAL_DB` (read-only `SELECT` Q18–Q21 + Realtime publication check) + `SOURCE` (`w-ms-1028` local WIP merged with `origin/main`)
- **Governing Rule**: Amendment **A2** (`amendments/A2-league-rails-instant-sync.md`) supersedes A1 for leagues:
  - **Locked to HitPay ONLY**: `memberships`, `boosts` (`products.product_kind = 'power_up'`)
  - **Open across all 3 rails with standalone domain toggles**: `flex_league`, `team_league`
  - **Per-product rail toggles**: `store` (`products.payment_rails`)

---

## 1. Live Database Read-Backs (`Q18–Q21` + Realtime Publication)

### `Q18` — `public.hitpay_settings.domain_rules` Keys & Current JSON
- Live keys: `["store", "flex_league", "memberships"]` (**missing** `team_league` and `boosts`).
- Live value:
```json
{
  "store": { "hitpay": true, "duitnow": true, "whatsapp": true },
  "flex_league": { "hitpay": true, "duitnow": true, "whatsapp": false },
  "memberships": { "hitpay": true, "duitnow": true, "whatsapp": false }
}
```
- **Defect confirmed live**: `memberships.duitnow` is `true` in live `hitpay_settings.domain_rules` (`M4` fixes data + adds `admin_update_domain_rule` guard for `memberships` and `boosts`).

### `Q19` — Live `public.admin_update_domain_rule` Function Definition
```sql
CREATE OR REPLACE FUNCTION public.admin_update_domain_rule(p_actor uuid, p_domain text, p_rail text, p_enabled boolean)
 RETURNS hitpay_settings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE v_row public.hitpay_settings;
BEGIN
  IF p_rail NOT IN ('hitpay','whatsapp','duitnow') THEN RAISE EXCEPTION 'invalid rail %', p_rail; END IF;
  IF coalesce(length(trim(p_domain)), 0) = 0 THEN RAISE EXCEPTION 'domain required'; END IF;
  UPDATE public.hitpay_settings
  SET domain_rules = jsonb_set(
        coalesce(domain_rules, '{}'::jsonb),
        ARRAY[p_domain],
        coalesce(domain_rules->p_domain, '{}'::jsonb) || jsonb_build_object(p_rail, p_enabled),
        true
      ),
      updated_at = now(), updated_by = p_actor
  WHERE id = 1
  RETURNING * INTO v_row;
  INSERT INTO public.admin_audit_log (actor_id, action, resource_type, resource_id, metadata)
  VALUES (p_actor, 'payment.domain_rule_updated', 'hitpay_settings', '1',
          jsonb_build_object('domain', p_domain, 'rail', p_rail, 'enabled', p_enabled));
  RETURN v_row;
END;
$function$
```
- **Note for L1 (`T101` + `T112`)**: Keep `RETURNS public.hitpay_settings` (not `jsonb` — PostgREST serializes composite return as JSON object) and add at top:
  ```sql
  IF p_domain IN ('memberships', 'boosts') AND p_rail <> 'hitpay' AND p_enabled THEN
    RAISE EXCEPTION 'rail_not_allowed_for_domain' USING ERRCODE = 'P0001', HINT = 'HitPay only (owner rule A2)';
  END IF;
  ```

### `Q20` — Live `public.products` Breakdown by `product_kind`
- `products.payment_rails` column does **not** exist live yet (`M4` adds it).
- Live counts across all `22` products:
  - `physical`: `13`
  - `digital_download`: `4`
  - `power_up`: `3`
  - `external_link`: `2`

### `Q21` — Live In-Flight Payments (`pending` / `pending_review`)
- `hitpay` / `pending`: `61` rows
- `duitnow` / `pending` or `pending_review`: **`0` rows**
- `whatsapp` / `pending` or `pending_review`: **`0` rows**
- Zero in-flight manual payments are stranded by locking `memberships` + `boosts`.

### `public_payment_methods` Columns & `supabase_realtime` Publication Check (A2 §T100)
- Live `public_payment_methods` columns (10 cols, single-row `id = 1` projection carrying `domain_rules` jsonb):
  `id`, `hitpay_enabled`, `whatsapp_enabled`, `duitnow_enabled`, `whatsapp_number`, `duitnow_qr_image_url`, `duitnow_account_name`, `duitnow_account_number`, `domain_rules`, `updated_at`.
  - Because `domain_rules` is already projected onto `public_payment_methods` and `M1` adds `hitpay_ready`, `duitnow_ready`, `whatsapp_ready`, every domain's effective rails (`store`, `memberships`, `boosts`, `flex_league`, `team_league`) can be computed deterministically in one row without changing `public_payment_methods`'s primary key (`id = 1`)!
- Live `pg_publication_tables` (`pubname = 'supabase_realtime'`):
  - `public.public_payment_methods`: **PRESENT**
  - `public.payments`: **PRESENT**
  - `public.orders`: **PRESENT**
  - `public.products`: **ABSENT** (`M4` / `T112` MUST add `public.products` to `supabase_realtime` so PDP `payment_rails` updates propagate in ≤ 2 s per FR-028-111!)
  - `public.session_lineup_spots`: **ABSENT** (`M3` adds it)

---

## 2. Source Code Grep (`domain_rules | resolveDomainRails | getPublicPaymentMethods`)

- `src/lib/hitpay-settings.server.ts:117,196` — `normalizeDomainRules(raw.domain_rules)`
- `src/lib/hitpay-runtime.server.ts:273,296` — `resolvePaymentRailSettings` / `parseDomainRules(row.domain_rules)` (`resolveDomainRails` not yet exported — `T011`/`T102`)
- `src/lib/payment-methods.functions.ts:53,58` — `getPublicPaymentMethods` server function
- `src/lib/use-realtime-payment-methods.ts:19,39,86` — `useRealtimePaymentMethods()` + `railAllowed(methods, domain, rail)`
- `src/lib/store-payment-settings.ts:10,24` — `railAllowed(methods, "store", ...)`
- `src/lib/orders.functions.ts:463-464` — `resolvePaymentRailSettings()` + `railEnabled()`
- `src/components/store/Checkout.tsx:56,926-928` — `railAllowed(methods, "store", "hitpay"|"duitnow"|"whatsapp")`

---

## 3. Payment Entry Points by Domain (`file:function` & Current Rail Reachability)

| Domain | Server Entry Point (`file:function`) | UI Entry Point | Reaches DuitNow / WhatsApp Today? | Spec 028 Target (A1 + A2) |
|---|---|---|---|---|
| **Store (Member)** | `src/lib/orders.functions.ts` (`createCheckoutOrder`, `startHitpayCheckout` via `src/lib/commerce-payment.server.ts`, `submitDuitnowReceipt`, `markWhatsappPaymentSent`) | `src/components/store/Checkout.tsx` | **YES** (checks `railEnabled(rails, "store", ...)` globally; does NOT intersect `products.payment_rails` yet, and mixed cart with `power_up` + `physical` allows manual rails because `Checkout.tsx:180` uses `items.every(...)`!) | Intersect global ready + domain `store` + every cart item's `products.payment_rails` via `resolveCheckoutRails({ domain: 'store', items })` (`T102`, `T108`). Any `power_up` item forces HitPay-only (`{hitpay:true, whatsapp:false, duitnow:false}`). |
| **Store (Guest)** | `src/lib/guest-checkout.functions.ts` (`createGuestOrderAndHitpaySession` / guest checkout fns) | `src/routes/checkout.guest.tsx` | **HitPay only** today (power_up already refused for guests via `QUOTE_SIGN_IN_REQUIRED` in `commerce-quote.server.ts:158`) | Enforce `resolveCheckoutRails({ domain: 'store', items })` in guest checkout + support manual DuitNow proof with `guest_token` (`T014`, `T102`). |
| **Boost XP (`power_up`)** | Sold through Store cart/checkout (`src/lib/orders.functions.ts` + `src/lib/commerce-order.server.ts`); catalogue in `src/lib/store-boosts.functions.ts` | `src/components/store/PowerUpRail.tsx` → `Cart.tsx` → `Checkout.tsx` | **PARTIAL DEFECT**: Pure `power_up` cart hides manual rails in UI (`Checkout.tsx:180`), but a **mixed cart** (`physical` + `power_up`) or direct server call to `submitDuitnowReceipt`/`markWhatsappPaymentSent` was NOT blocked server-side! | **LOCKED HitPay-only**: DB CHECK `products_power_up_hitpay_only_check` (`M4`), `domain_rules.boosts` locked, and `resolveCheckoutRails` intersects item rails so a mixed cart with `power_up` resolves to `['hitpay']` (or `[]` if HitPay off) (`T101`, `T102`, `T108`, `T109`). |
| **Memberships** | `src/lib/membership-billing.functions.ts` (`startMembershipCheckout` / recurring billing handlers at lines 114, 302, 692, 1316) | `src/routes/membership.tsx` | **NO** (HitPay only in code, though live `domain_rules.memberships.duitnow` was `true`) | **LOCKED HitPay-only**: Enforce `resolveCheckoutRails({ domain: 'memberships', items: [] })` server-side (`T102`), lock matrix row (`T114`), show "Secure checkout by HitPay" (`T109`). |
| **Flex League Entry** | `src/lib/flex-leagues.functions.ts`: `startFlexEntryCheckout` (line 737, HitPay via `orders` + `order_entitlements` `kind='flex_entry'`) and `joinFlexDivision` (line 486, legacy `duitnow_receipt` text ref without QR/OCR/order) | `src/components/leagues/flex/FlexJoinSheet.tsx` | **LEGACY PARTIAL**: `startFlexEntryCheckout` is HitPay-only; `joinFlexDivision` had an old `duitnow_receipt` text string without `orders`/`payments`/OCR or `pending_review` gate (inserted active `flex_players` immediately!). | **OPEN ALL 3 RAILS (A2)**: Standalone `flex_league` toggles (`T112`, `T114`). Manual DuitNow/WhatsApp creates `orders` + `order_entitlements` (`kind='flex_entry'`) + `payments` (`pending_review`), runs QR+OCR (`T113`), holds spot 24h (D14), and activates `flex_players` ONLY on admin "Approve & Fulfil" via `fulfil_order_entitlement` CAS (`T015`, `T113`, `T115`). |
| **Team League Entry** | `src/lib/leagues.functions.ts`: `registerForLeagueSeason` (line 330, creates `league_teams` with `status='pending_payment'`; line 387 explicitly threw `MANUAL_RAIL_CLOSED_MESSAGE` on `duitnow_receipt`) + `startLeagueTeamCheckout` (line 923 → `src/lib/entry-checkout.server.ts:startEntryCheckout`, creates `orders` + `order_entitlements` `kind='league_entry'`) | `src/routes/leagues.$leagueId.register.$seasonId.tsx`, `src/routes/clubs_.$clubId.teams.new.tsx` | **NO** (HitPay only via `startLeagueTeamCheckout`; manual rail explicitly closed at line 387) | **OPEN ALL 3 RAILS (A2)**: Standalone `team_league` toggles (`T112`, `T114`). `startLeagueTeamCheckout` / manual league checkout creates `orders` + `order_entitlements` (`kind='league_entry'`, `target_id=team.id`) + `payments` (`pending_review`) for DuitNow/WhatsApp (`T113`, `T115`), confirming `league_teams.status = 'confirmed'` ONLY on paid CAS approval! |
