# Contract — MCP store tools G1–G10 (FR-020..030)

## Shared protocol (all mutation tools)

The two calls use the same input; only `confirm` differs.

```
input  : { product_id: uuid, ...typed fields..., confirm?: false, diff_hash?: string }
preview: confirm absent or false
       → { mode:"preview", diff:{field:{before,after}}, diff_hash, warnings[] }   // writes 0 rows
confirm: confirm:true + diff_hash
       → { mode:"applied", changed:boolean, audit_id|null }
```

**Steps on confirm**
1. Run `requireStaff(ctx, STORE_ROLES)` again. A role revoked since the preview gives `forbidden`.
2. Re-read the product and recompute the diff. If its hash differs from `diff_hash`, return `isError:true`, code `stale_preview`.
3. In **one transaction**, apply the change and insert one `store_audit_log` row:
   - `action = "mcp.<tool>"`
   - `idempotency_key = sha256(tool|product_id|diff_hash)`
   - unique index on `idempotency_key`
4. Retry and no-op cases:
   - A retry with the same key → `{changed:false, audit_id:<existing>}`. No new row is written.
   - No-op (empty diff) → `{changed:false, audit_id:null}`. No audit row is written.

**Errors**
- Validation failures return `isError:true` with an actionable message, not a protocol error. Source: MCP 2025-11-25, tools §Error Handling.
- Tool annotations:
  - `readOnlyHint:false`
  - `destructiveHint`: true for delete and variant clear, false otherwise
  - `idempotentHint:true`, because confirm is keyed by `idempotency_key`

## Tools

| Gap | Tool | New typed input (zod `.strict()`) | Refusals |
|---|---|---|---|
| G1 | `store_set_product_active` mode `restore` | `{product_id, mode:"unpublish"\|"archive"\|"restore"}` | not archived → `not_archived`; slug collision → suffix and report |
| G2 | `store_delete_product` (new) | `{product_id}` | any `order_items` on any variant → `has_orders` + `suggest:"archive"` |
| G3/G4/G5/G9 | `store_update_product_draft` | `productSchema.partial().omit({id,is_active,validation_intent}).strict()` + `customer_input_schema` (via `parseProductInputDraft`) + `publish_at`/`early_access_until: string.datetime().nullable()` | unknown or protected key → `unknown_field`; readiness fails on due publish → `not_ready` |
| G6 | `store_manage_product_media` actions `set_video`, `set_spin`, `set_primary_media` | `video:{url, poster_url, aspect>0, height?}`, `spin_frames: url[] (1..72)`, `primary_media:"image"\|"video"\|"spin"` | spin >72; primary set to an absent media kind |
| G7 | `store_set_variants` | `variants:[{id?:uuid, sku, size?, color?, price_cents:int≥0, stock:int≥0, package_id?:uuid}]`, `clear?:boolean`. Converge T070: `product_variants` has no `title` column; `size` and `color` are the owned differentiators, and `gtin`/`mpn` stay out of this tool. | empty list without `clear:true`; removing an ordered variant → `variant_has_orders` |
| G8 | `store_create_digital_upload` (new) + `store_attach_digital_asset` `storage_path` | `{product_id, filename, content_type, size_bytes ≤ MAX_DIGITAL_ASSET_BYTES}` / `{product_id, storage_path}` | preview issues **no** URL; attach with no object at path → `object_missing`; path not under `buildDigitalAssetPath(product_id)` → `path_mismatch` |
| G10 | `store_manage_product_packages` (new) | `{product_id, link?: uuid[], unlink?: uuid[]}` | package not owned by product → `not_owned`; unlinking the last package while `requires_package` → `requires_package` |

## Safe delete RPC (in `20261017092000_store_safe_delete_and_audit.sql`)

```sql
set lock_timeout = '8s';
alter table public.store_audit_log add column if not exists idempotency_key text;
create unique index if not exists store_audit_log_idem_uq on public.store_audit_log(idempotency_key) where idempotency_key is not null;

-- Decided in Phase A (analyze A1): callers are server-side with the service role, where auth.uid() is NULL.
-- So the verified actor is passed explicitly and the function is executable by service_role ONLY.
create or replace function public.delete_store_product_if_unordered(p_product_id uuid, p_actor uuid)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_actor is null or not (public.has_role(p_actor,'admin') or public.has_role(p_actor,'store_manager')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.products where id = p_product_id for update;          -- serialize concurrent deletes/edits
  if not found then return 'not_found'; end if;
  if exists (select 1 from public.order_items oi join public.product_variants v on v.id = oi.variant_id
             where v.product_id = p_product_id) then
    return 'has_orders';
  end if;
  begin
    delete from public.products where id = p_product_id;
  exception when foreign_key_violation then
    return 'has_orders';   -- an order line committed after the EXISTS check: FK order_items.variant_id ON DELETE RESTRICT wins
  end;
  return 'deleted';
end $$;
revoke all on function public.delete_store_product_if_unordered(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_store_product_if_unordered(uuid, uuid) to service_role;
```

Callers are the MCP `store_delete_product` tool and the admin UI `deleteProduct`, both through the service-role client. Each caller runs its TypeScript staff check first (`requireStaff(ctx, STORE_ROLES)` for MCP, `assertStaff(userId, STORE_WRITE_ROLES)` for the UI) and then passes the verified user ID as `p_actor`.

The SQL role check is defence in depth. Because of T009, a super_admin passes it through `has_role(p_actor, 'admin')`.

The race guarantee covers an order inserted between the EXISTS check and the delete. The variant FK raises `foreign_key_violation`, the delete returns `has_orders`, and nothing is deleted. Test both interleavings, and also a product with more than 1000 variants.

## Registry

- `src/lib/mcp/index.ts`: 107 → **110** tools. The three new tools are `store_delete_product`, `store_create_digital_upload` and `store_manage_product_packages`.
- `src/test/mcp-registry-count.test.ts` must assert `toHaveLength(110)`.
- The store_manager lane test must include the new tools, and the generic-role refusals must stay.
