import {
  productMediaSlotKey,
  projectMediaSlotRow,
  readMediaSlotProjection,
  type ProjectedMediaSlot,
} from "./product-media-slots";
type SlotQuery = {
  in(column: string, values: readonly string[]): SlotQuery;
  order(column: string): SlotQuery;
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: Record<string, unknown>[] | null; error: { code?: string } | null }>;
};
type PublicClient = { from: (table: string) => { select(columns: string): SlotQuery } };
type ReadOptions = { slotKeys?: readonly string[]; maxRows?: number };
export async function readPublicMediaSlots(
  client: PublicClient,
  ids: string[],
  options: ReadOptions = {},
) {
  const map = new Map<string, ProjectedMediaSlot[]>();
  const slotKeys =
    options.slotKeys === undefined
      ? undefined
      : [...new Set(options.slotKeys.filter((key) => productMediaSlotKey.safeParse(key).success))];
  const maxRows = options.maxRows ?? 10000;
  if (
    !ids.length ||
    slotKeys?.length === 0 ||
    !Number.isSafeInteger(maxRows) ||
    maxRows < 1 ||
    maxRows > 10000
  )
    return map;
  // Optional new projection must not take the legacy catalogue down before migration.
  // Filtered display-only callers can use a tighter cap; existing callers are unchanged.
  try {
    for (let i = 0; i < ids.length; i += 20) {
      const batch = ids.slice(i, i + 20);
      for (let offset = 0; offset < maxRows; offset += 250) {
        let query = client
          .from("store_public_product_media_slots")
          .select(
            "product_id,slot_key,variant_id,asset_id,gallery_image_id,asset_path,gallery_url,alt,version",
          )
          .in("product_id", batch);
        if (slotKeys) query = query.in("slot_key", slotKeys);
        const pageSize = Math.min(250, maxRows - offset);
        const { data, error } = await query
          .order("product_id")
          .order("slot_key")
          .range(offset, offset + pageSize - 1);
        if (error) {
          if (!["42P01", "PGRST205", "PGRST204"].includes(error.code ?? ""))
            console.warn(
              "[store-media-slots] optional projection unavailable",
              error.code ?? "read_failed",
            );
          return new Map<string, ProjectedMediaSlot[]>();
        }
        for (const row of data ?? []) {
          if (
            typeof row.product_id !== "string" ||
            typeof row.slot_key !== "string" ||
            !batch.includes(row.product_id) ||
            (slotKeys && !slotKeys.includes(row.slot_key))
          )
            continue;
          const slot = projectMediaSlotRow(row, process.env.SUPABASE_URL);
          if (!slot) continue;
          const list = map.get(row.product_id) ?? [];
          list.push(slot);
          map.set(row.product_id, list);
        }
        if ((data ?? []).length < pageSize) break;
        if (offset + pageSize >= maxRows) {
          console.warn("[store-media-slots] projection cap exceeded");
          return new Map<string, ProjectedMediaSlot[]>();
        }
      }
    }
  } catch {
    console.warn("[store-media-slots] optional projection unavailable");
    return new Map<string, ProjectedMediaSlot[]>();
  }
  return new Map([...map].map(([id, slots]) => [id, readMediaSlotProjection(slots)]));
}
