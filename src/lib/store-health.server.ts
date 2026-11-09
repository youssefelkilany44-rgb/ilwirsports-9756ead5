/**
 * Can a stranger actually see the shop?
 *
 * The storefront was empty for every guest and every crawler from migration
 * 20260815072840 until 2026-09-07 — the products policy was narrowed to
 * `TO authenticated`, RLS filtered anon to nothing, and RLS filters SILENTLY.
 * Every gate stayed green. The build passed. `/store` returned HTTP 200. The
 * only way to see it was to ask the database the way a stranger does, and
 * nothing in the app ever did.
 *
 * So this does. It calls the public REST endpoint with the PUBLISHABLE key —
 * the same credential a browser holds — and reports what came back. Three
 * questions, and the third is the one that makes the first two mean something:
 *
 *   1. can anon read the public catalogue view, and are there rows in it?
 *   2. can anon read the children a product page needs?
 *   3. is anon still DENIED the raw products table?
 *
 * Without (3) a "healthy" result could just mean the boundary is wide open.
 *
 * Server-only. The publishable key is not a secret — it ships in the browser —
 * but it is never returned, logged or echoed by anything here.
 */

export type CatalogueCheck = {
  name: string;
  pass: boolean;
  /** What was expected, in words an operator can act on. */
  expected: string;
  /** What actually happened. Status codes and counts only. */
  actual: string;
};

export type CatalogueHealth = {
  ok: boolean;
  checkedAt: string;
  checks: CatalogueCheck[];
  /** One sentence for the operator. Never a stack trace. */
  summary: string;
};

const TIMEOUT_MS = 8000;

type RestResult = { status: number; count: number | null; error: string | null };

async function restGet(url: string, key: string, path: string): Promise<RestResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`${url}/rest/v1/${path}`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        // Ask for the exact count: "200 with an empty body" is the failure
        // shape, and a count is what distinguishes it from "no rows exist".
        Prefer: "count=exact",
      },
      signal: controller.signal,
    });
    const range = response.headers.get("content-range");
    const total = range?.split("/")?.[1];
    const count = total && total !== "*" ? Number(total) : null;
    let error: string | null = null;
    if (!response.ok) {
      const body = (await response.text()).slice(0, 200);
      try {
        error = JSON.parse(body)?.code ?? body;
      } catch {
        error = body;
      }
    }
    return { status: response.status, count, error };
  } catch (cause) {
    return {
      status: 0,
      count: null,
      error: cause instanceof Error ? cause.message : "request failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probePublicCatalogue(
  env: { SUPABASE_URL?: string; SUPABASE_PUBLISHABLE_KEY?: string } = process.env as never,
): Promise<CatalogueHealth> {
  const checkedAt = new Date().toISOString();
  const url = (env.SUPABASE_URL ?? "").replace(/\/+$/, "");
  const key = env.SUPABASE_PUBLISHABLE_KEY ?? "";
  if (!url || !key) {
    return {
      ok: false,
      checkedAt,
      checks: [],
      summary:
        "Cannot check: SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY is not configured on the server.",
    };
  }

  const [catalogue, variants, rawTable] = await Promise.all([
    restGet(url, key, "store_public_products?select=id&limit=1"),
    restGet(url, key, "store_public_product_variants?select=id&limit=1"),
    restGet(url, key, "products?select=id&limit=1"),
  ]);

  const checks: CatalogueCheck[] = [
    {
      name: "Guests can read the catalogue",
      expected: "HTTP 200/206 with at least one product",
      actual:
        (catalogue.status === 200 || catalogue.status === 206)
          ? `HTTP ${catalogue.status}, ${catalogue.count ?? "unknown"} product${catalogue.count === 1 ? "" : "s"}`
          : `HTTP ${catalogue.status}${catalogue.error ? ` (${catalogue.error})` : ""}`,
      pass: (catalogue.status === 200 || catalogue.status === 206) && (catalogue.count ?? 0) > 0,
    },
    {
      name: "Guests can read variants and prices",
      expected: "HTTP 200/206 with at least one variant",
      actual:
        (variants.status === 200 || variants.status === 206)
          ? `HTTP ${variants.status}, ${variants.count ?? "unknown"} variant${variants.count === 1 ? "" : "s"}`
          : `HTTP ${variants.status}${variants.error ? ` (${variants.error})` : ""}`,
      pass: (variants.status === 200 || variants.status === 206) && (variants.count ?? 0) > 0,
    },
    {
      // The control. Without it, "healthy" could mean the boundary is open.
      name: "Guests are still denied the private product table",
      expected: "HTTP 401/403 — permission denied",
      actual:
        (rawTable.status === 200 || rawTable.status === 206)
          ? (rawTable.count ?? 0) > 0
            ? `HTTP ${rawTable.status} and ${rawTable.count} rows — the private table is READABLE`
            : // Measured live on 2026-09-07: exactly this. The grant is still
              // there and only RLS's zero-row filter is hiding the data, which
              // is one policy change away from being a leak. It is also why the
              // storefront is empty: the same silence protects and breaks.
              `HTTP ${rawTable.status} with ${rawTable.count ?? "unknown"} rows — the grant is still in place; only RLS may be hiding the data`
          : `HTTP ${rawTable.status}${rawTable.error ? ` (${rawTable.error})` : ""}`,
      pass: rawTable.status === 401 || rawTable.status === 403,
    },
  ];

  const failed = checks.filter((check) => !check.pass);
  const catalogueEmpty = (catalogue.status === 200 || catalogue.status === 206) && catalogue.count === 0;

  return {
    ok: failed.length === 0,
    checkedAt,
    checks,
    summary:
      failed.length === 0
        ? "A logged-out visitor can see the shop, and cannot see anything private."
        : catalogueEmpty
          ? "The storefront is EMPTY for guests: the database answered HTTP 200/206 with zero rows. This can be a missing policy or no published products — it does not raise an error anywhere."
          : `${failed.length} of ${checks.length} checks failed. ${failed[0].name}: ${failed[0].actual}.`,
  };
}
