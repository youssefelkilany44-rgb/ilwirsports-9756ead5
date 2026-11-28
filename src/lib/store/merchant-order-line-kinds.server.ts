import { resolveMerchantOrderLineKind } from "./merchant-order-presentation";
/**
 * Spec037 independent review: listOrders previously sent order_items(*) without
 * product_kind. Never infer physical fulfilment from an order title, order status
 * or the broad store_product domain. Hydrate variant kinds from server data.
 */
type OrderLine = { variant_id?: string | null; product_kind?: string | null; product_kind_verified?: boolean };
type OrderRow = {
  order_items?: OrderLine[] | null;
  commerce_quote?: unknown;
  product_kind_resolution?: "verified" | "partial" | "unavailable";
};
type VariantRow = {
  id?: string | null;
  products?: { product_kind?: string | null } | { product_kind?: string | null }[] | null;
};
export type VariantClient = {
  from(table: string): {
    select(columns: string): {
      in(column: string, ids: string[]): PromiseLike<{ data: VariantRow[] | null; error: unknown }>;
    };
  };
};
const VALID_KINDS = new Set(["physical", "digital_download", "power_up", "external_link"]);

export async function attachVerifiedOrderItemKinds(
  orders: OrderRow[],
  db: VariantClient,
): Promise<void> {
  const ids = [...new Set(orders.flatMap((order) =>
    (order.order_items ?? []).map((item) => item.variant_id).filter((id): id is string => typeof id === "string" && id.length > 0),
  ))];
  if (!ids.length) {
    for (const order of orders) {
      order.order_items = (order.order_items ?? []).map(item=>({...item,product_kind:null,product_kind_verified:false}));
      order.product_kind_resolution = order.order_items.length ? "partial" : "verified";
    }
    return;
  }
  const kindByVariant = new Map<string, string>();
  try {
    // Stay below common PostgREST max-row limits, regardless of order count.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const slice = ids.slice(offset, offset + 100);
      const { data, error } = await db.from("product_variants")
        .select("id, products:product_id(product_kind)").in("id", slice);
      if (error || !Array.isArray(data)) throw new Error("Product kind read failed");
      for (const row of data) {
        const products = Array.isArray(row.products) ? row.products[0] : row.products;
        const kind = products?.product_kind;
        if (typeof row.id === "string" && typeof kind === "string" && VALID_KINDS.has(kind)) {
          const previous = kindByVariant.get(row.id);
          kindByVariant.set(row.id, previous && previous !== kind ? "unknown" : kind);
        }
      }
    }
  } catch {
    // A failed join cannot certify a kind. Only an exact persisted quote line may recover it.
    for (const order of orders) {
      order.order_items = (order.order_items ?? []).map(item=>{
        const kind=resolveMerchantOrderLineKind({...item,product_kind:null,product_kind_verified:undefined},order.commerce_quote);
        return {...item,product_kind:kind,product_kind_verified:kind!==null};
      });
      order.product_kind_resolution = "unavailable";
    }
    return;
  }
  for (const order of orders) {
    let complete = true;
    order.order_items = (order.order_items ?? []).map((item) => {
      const catalogKind = item.variant_id ? kindByVariant.get(item.variant_id) : undefined;
      const kind = catalogKind === "unknown" ? null : resolveMerchantOrderLineKind({...item,product_kind:catalogKind??null,product_kind_verified:undefined},order.commerce_quote);
      if (!kind) complete = false;
      return { ...item, product_kind: kind, product_kind_verified: kind !== null };
    });
    order.product_kind_resolution = complete ? "verified" : "partial";
  }
}
