# Spec 028 — Amendment A1: rail scoping, per-product rails, all digital types, DuitNow QR control

Date 2026-10-31 17:28 MYT · Source: owner message (OWNER_INPUT §Amendment A1) · Append-only: nothing earlier is deleted. A1 extends `plan.md`, `data-model.md`, `contracts/contracts.md`, `quickstart.md`, `analyze.md` and `PIP.md` decisions; where it conflicts with them, A1 wins.

## 1. Owner rules (normalised)
| Thing being paid | Rails allowed | Control |
|---|---|---|
| Memberships | HitPay only | locked (server + DB) |
| Boost XP (`product_kind='power_up'`) | HitPay only | locked |
| Flex League entry | HitPay only | locked |
| Team League entry | HitPay only | locked |
| Store physical products | HitPay · WhatsApp · DuitNow QR + OCR | per-product toggles |
| Store digital products (any type) | HitPay · WhatsApp · DuitNow QR + OCR | per-product toggles |
| Store free products (price 0) | none (free claim) | – |
| Store DuitNow QR | owner uploads any DuitNow QR | verify → confirm → history/restore |

## 2. Live evidence (2026-10-31, read-only via ILWIR MCP + Lovable SQL)
- ILWIR Sports connector is reconnected: 150 tools listed (`echo` … `pick_my_lineup_spot`).
- `hitpay_settings`: mode `sandbox`; hitpay/duitnow/whatsapp all enabled; `duitnow_qr_image_url = null` (G4 defect still open).
- `domain_rules` (live): `store {hitpay,duitnow,whatsapp: true}`, `memberships {hitpay:true, duitnow:true, whatsapp:false}`, `flex_league {all true}`. **No `team_league`, no `boosts` key.** Memberships and Flex currently allow manual rails, which breaks the owner rule.
- `products.product_kind` check: `physical | power_up | digital_download | external_link`. Counts: physical 13, power_up 3, digital_download 4 (3 free), external_link 2.
- `products` has `payment_policy` (external_provider/apple_iap/google_play/none). **Do not reuse it for rails**; it is a different concept.
- There is no per-product rail field anywhere, and no license-code storage. `product_entitlements` has status/downloads_used only.
- Digital uploads today: private `store-digital` bucket, allow-list pdf, zip, epub, mp4, mp3, png, jpg, ≤ 200 MB (MCP `store_create_digital_upload`).
- The QR verifier already exists: `src/lib/payment-qr-verify.server.ts` (used by `host_upload_payment_qr`; checksum, Malaysia, provider; private `manual-payments` storage; audit `store_audit_log`). Reuse it; do not write a second decoder.
- GitHub `main` code search for `domain_rules` = 0 hits, so the domain matrix code exists only in the owner's local WIP (`a1979875` + 45 dirty paths). T001/T002 must preserve it first.

## 3. Decisions (defaults apply unless the owner changes them)
- **D8** HitPay-only domains are enforced in three places: the DB RPC (`admin_update_domain_rule` refuses), the server resolver (T102), and the UI (locked cells).
- **D9** In-flight manual payments for memberships/flex created before M4 are honoured (still reviewable); no new ones can be created after M4.
- **D10** One store DuitNow QR is active at a time, with full history and restore. Per-product QR is not in scope unless the owner asks.
- **D11** When a QR verifies, `duitnow_account_name` = decoded merchant name, and `duitnow_account_number` becomes optional. This amends M1: `duitnow_ready = enabled AND qr_image_url present AND duitnow_qr_verified_at present AND account_name present`.
- **D12** Mixed cart (power_up + store items) → HitPay only (intersection rule), with a hint to split.
- **D13** Free products never show payment rails.

## 4. Data model
### M4 `supabase/migrations/20261101093000_rail_scoping_and_product_rails.sql`
```sql
set lock_timeout = '8s';

-- 4a. per-product rails (store products)
alter table public.products
  add column if not exists payment_rails jsonb not null
    default '{"hitpay":true,"whatsapp":true,"duitnow":true}'::jsonb;

alter table public.products drop constraint if exists products_payment_rails_shape_check;
alter table public.products add constraint products_payment_rails_shape_check check (
  jsonb_typeof(payment_rails) = 'object'
  and payment_rails ?& array['hitpay','whatsapp','duitnow']
  and jsonb_typeof(payment_rails->'hitpay') = 'boolean'
  and jsonb_typeof(payment_rails->'whatsapp') = 'boolean'
  and jsonb_typeof(payment_rails->'duitnow') = 'boolean');

-- Boost XP is HitPay only
update public.products
   set payment_rails = '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb
 where product_kind = 'power_up';
alter table public.products drop constraint if exists products_power_up_hitpay_only_check;
alter table public.products add constraint products_power_up_hitpay_only_check check (
  product_kind <> 'power_up'
  or payment_rails = '{"hitpay":true,"whatsapp":false,"duitnow":false}'::jsonb);
-- "paid active product needs ≥1 rail" is enforced in the server fn + publish readiness (not a CHECK, so drafts can be edited freely).

-- 4b. domain lock (data). Keys are verified by T100 (Q18); add missing keys.
update public.hitpay_settings
   set domain_rules = coalesce(domain_rules, '{}'::jsonb)
     || jsonb_build_object(
          'memberships', '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
          'flex_league', '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
          'team_league', '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb,
          'boosts',      '{"hitpay":true,"duitnow":false,"whatsapp":false}'::jsonb),
       updated_at = now();
-- 4c. admin_update_domain_rule: COPY its current body (Q19) and add at the top:
--   if p_domain in ('memberships','boosts','flex_league','team_league') and p_rail <> 'hitpay' and p_enabled then
--     raise exception 'rail_not_allowed_for_domain' using errcode='P0001', hint='HitPay only (owner rule A1)';
--   end if;
-- Keep security definer, search_path = '', grants.

-- 4d. DuitNow QR verification + history
alter table public.hitpay_settings
  add column if not exists duitnow_qr_verified_at timestamptz null,
  add column if not exists duitnow_qr_merchant_name text null;

create table if not exists public.store_duitnow_qr_history (
  id uuid primary key default gen_random_uuid(),
  image_path text not null,
  merchant_name text null,
  verify_result jsonb not null default '{}'::jsonb,
  uploaded_by uuid null,
  created_at timestamptz not null default now(),
  activated_at timestamptz null,
  deactivated_at timestamptz null);
alter table public.store_duitnow_qr_history enable row level security;
revoke all on public.store_duitnow_qr_history from anon, authenticated;
grant select, insert, update on public.store_duitnow_qr_history to service_role;

-- 4e. M1 amendment: in sync_public_payment_methods() use
--   duitnow_ready = s.duitnow_enabled
--     and nullif(btrim(s.duitnow_qr_image_url),'') is not null
--     and s.duitnow_qr_verified_at is not null
--     and nullif(btrim(s.duitnow_account_name),'') is not null
-- (account number optional, D11). If M1 is not yet applied, edit M1's file instead and note it.
```
Read-back: Q18–Q21.

### M5 `supabase/migrations/20261101094000_product_license_codes.sql`
```sql
set lock_timeout = '8s';
create table if not exists public.product_license_codes (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  code_ciphertext text not null,          -- encrypt with the existing Vault/pgcrypto pattern; never plaintext
  code_hash text not null,                -- sha256 for dedupe
  status text not null default 'available' check (status in ('available','assigned','revoked')),
  entitlement_id uuid null references public.product_entitlements(id),
  assigned_at timestamptz null,
  created_by uuid null,
  created_at timestamptz not null default now(),
  unique (product_id, code_hash));
create index if not exists product_license_codes_avail_idx
  on public.product_license_codes (product_id) where status = 'available';
alter table public.product_license_codes enable row level security;
revoke all on public.product_license_codes from anon, authenticated;
grant select, insert, update on public.product_license_codes to service_role;
-- Buyer reads their code only through a SECURITY DEFINER fn that checks entitlement ownership (or guest token).
```

## 5. Digital types (`products.metadata.digital_type`)
| digital_type | product_kind | Delivery | Allowed files |
|---|---|---|---|
| `pdf` / `ebook` | digital_download | signed download, `download_limit` | pdf, epub |
| `photo` / `photo_pack` | digital_download | signed download / zip | jpg, png, webp, zip |
| `audio` | digital_download | signed download | mp3, m4a, wav |
| `video` | digital_download | signed download | mp4, mov |
| `template` | digital_download | signed download | docx, xlsx, pptx, csv, psd, ai, zip |
| `font` / `preset` | digital_download | signed download | otf, ttf, woff2, xmp, zip |
| `link` | external_link | revealed after paid | https only (existing check) |
| `license_code` | digital_download (+ M5 pool) | code reveal after paid | – |
| `bundle` | digital_download | several of the above | zip |
Never allowed: exe, msi, dmg, apk, bat, sh, js, html, svg, php. The extension must match the magic bytes.

## 6. Contracts (additions)
| Fn | Input (`.strict()`) | Output | Auth |
|---|---|---|---|
| `resolveCheckoutRails` (server only) | `{ domain: 'store'|'memberships'|'boosts'|'flex_league'|'team_league', items:[{product_id, variant_id?, quantity}] }` | `{ rails: ('hitpay'|'whatsapp'|'duitnow')[], limited_by: [{product_id, title, rails}], free: boolean }` | internal |
| `updateProductPaymentRails` | `{ product_id, payment_rails:{hitpay,whatsapp,duitnow} }` (bulk: `product_ids[]`) | product | admin/store manager |
| `uploadStoreDuitNowQr` | `{ file_path }` | `{ merchant_name, checks, diff_hash }` | admin |
| `confirmStoreDuitNowQr` | `{ file_path, diff_hash, account_name_override? }` | settings | admin |
| `restoreStoreDuitNowQr` / `removeStoreDuitNowQr` | `{ history_id }` / `{}` | settings | admin |
| `addLicenseCodes` | `{ product_id, codes: string[] (≤ 5000) }` | `{ added, duplicates }` | admin/store manager |
Errors: `[rail_not_allowed_for_domain]`, `[no_common_payment_rail]`, `[product_needs_a_rail]`, `[duitnow_qr_invalid]`, `[file_type_not_allowed]`, `[license_codes_exhausted]`.

MCP (registry 155 → 157): `admin_set_product_payment_rails {product_id, payment_rails, confirm_token?}`, `admin_set_store_duitnow_qr {image_url, account_name_override?, confirm_token?}`. `admin_create_advanced_product` gains `payment_rails?`, `digital_type?`. All: preview → 15-min token → `store_audit_log`.

Realtime: `rails:public` also listens to `products` UPDATE of `payment_rails` for the open PDP (filter `id=eq.<id>`).

## 7. Plan additions
- Lanes: L0 T100 · L1 T101–T105 (M4, M5, resolver, QR backend, digital) · L2 T106 · L3 T108–T109 · L4 T107 (product editor + `store-admin.functions.ts`) · L5 T110 · LZ T111.
- Migration order for Phase C (extends plan.md): … → M1 `20261101090000` → M2 `20261101091000` → M3 `20261101092000` → **M4 `20261101093000`** → **M5 `20261101094000`**.
- Why migrations are not applied now: the owner allowed Lovable apply, but M4 needs the T100 read-backs (live function bodies) and the code from L1 that enforces it. Applying data locks before the code ships would make the live admin matrix show states the old UI cannot explain. Phase C applies M1–M5 together, with read-backs.

## 8. Quickstart additions
```sql
-- Q18 domain keys
select jsonb_object_keys(domain_rules) k from public.hitpay_settings;
-- Q19 domain-rule RPC body
select pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname='admin_update_domain_rule';
-- Q20 product rails sanity (after M4)
select product_kind, payment_rails, count(*) from public.products group by 1,2 order by 1;
-- Q21 manual payments in flight on HitPay-only domains (D9)
select p.status, p.provider, count(*) from public.payments p
 where p.status in ('pending','pending_review') group by 1,2;
```
Click paths (DEPLOYED_BROWSER, 375 px):
- CP9 Admin → product → turn WhatsApp off → PDP on a second device drops the WhatsApp chip ≤ 2 s.
- CP10 Membership checkout and a boost product show HitPay only, even with DuitNow/WhatsApp globally on.
- CP11 Cart with a physical item (HitPay only) + a PDF (DuitNow only) → `[no_common_payment_rail]` card → "Split order" works.
- CP12 Upload a DuitNow QR → merchant name shown → confirm → checkout shows the new QR; restore the old one from history; remove → DuitNow tile disappears.
- CP13 DuitNow-paid PDF → "In review" → Approve & Fulfil → download unlocks; a license-code product reveals one code.

## 9. Coverage (extends analyze.md)
| FR | Tasks |
|---|---|
| 100 | T100, T101, T102, T106, T109 |
| 101 | T101, T107, T108 |
| 102 | T102, T108 |
| 103 | T102, T107 |
| 104 | T104, T105, T108 |
| 105 | T102, T015 (existing approve path), T108 |
| 106 | T103, T106, T101 (4d/4e) |
| 107 | T110 |
Re-check of earlier owner asks: all still mapped (analyze.md §Coverage); A1 changes none of them except FR-014 (superseded line) and SC-4 (155 → 157).

## 10. Open questions (defaults in §3 apply until answered)
- Q1 "crypto application" was read as "payment application". If crypto payments were meant, that is a separate rail and is not in scope.
- Q2 D9 in-flight manual payments: honour (default) or cancel?
- Q3 D10 one store QR (default) or a QR per product?
- Q4 D11 account number optional when the QR verifies (default yes)?
- Q5 D12 mixed boost + store cart: HitPay only (default) or force split?
