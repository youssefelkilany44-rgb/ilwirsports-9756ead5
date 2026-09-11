/**
 * Pure HTML / JSON-LD product parsing helpers.
 *
 * Extracted from product-import.functions.ts so BOTH the server function path
 * and the source adapters (src/lib/product-source-adapters.server.ts) parse a
 * page exactly the same way. A second parser is a second opinion about catalog
 * truth — that is how invented product facts ship.
 *
 * Pure + DOM-free + node-free: safe to unit test and safe to import anywhere.
 */

export function decodeEntities(s: string): string {
  return s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function extractMeta(html: string, key: "property" | "name", val: string): string | null {
  const escaped = val.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<meta[^>]+${key}=["']${escaped}["'][^>]*content=["']([^"']+)["']`, "i");
  const m = html.match(re);
  if (m) return decodeEntities(m[1]);
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*${key}=["']${escaped}["']`, "i");
  const m2 = html.match(re2);
  return m2 ? decodeEntities(m2[1]) : null;
}

export function extractTitle(html: string): string | null {
  const m = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return m ? decodeEntities(m[1]).trim() : null;
}

export type JsonObject = Record<string, unknown>;

export function asJsonObject(value: unknown): JsonObject | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

export function extractJsonLd(html: string): JsonObject[] {
  const out: JsonObject[] = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    try {
      const parsed: unknown = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) {
        out.push(
          ...parsed.map(asJsonObject).filter((value): value is JsonObject => value !== null),
        );
      } else {
        const parsedObject = asJsonObject(parsed);
        const graph = parsedObject?.["@graph"];
        if (Array.isArray(graph)) {
          out.push(
            ...graph.map(asJsonObject).filter((value): value is JsonObject => value !== null),
          );
        } else if (parsedObject) {
          out.push(parsedObject);
        }
      }
    } catch {
      /* skip malformed */
    }
  }
  return out;
}

export function findProductSchema(blocks: JsonObject[]): JsonObject | null {
  for (const b of blocks) {
    const t = b?.["@type"];
    if (t === "Product" || (Array.isArray(t) && t.includes("Product"))) return b;
  }
  return null;
}

export function extractFirstImgs(html: string, baseUrl: string, max = 6): string[] {
  const urls: string[] = [];
  const re = /<img[^>]+src=["']([^"']+)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) && urls.length < max) {
    try {
      const abs = new URL(m[1], baseUrl).toString();
      if (/^https?:/.test(abs) && !urls.includes(abs)) urls.push(abs);
    } catch {
      /* skip */
    }
  }
  return urls;
}
