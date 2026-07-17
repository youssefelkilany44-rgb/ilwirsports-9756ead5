/**
 * JSON-LD validator for ILWIR's SEO surfaces.
 *
 * Validates the required fields for the schema.org types we ship:
 * SportsClub, SportsEvent, Person, BreadcrumbList, FAQPage. Designed to
 * be called by the SEO scan and by a vitest assertion so regressions
 * surface before a deploy.
 */

export type JsonLdError = {
  type: string;
  missing: string[];
  detail?: string;
};

export type JsonLdValidationResult = {
  ok: boolean;
  errors: JsonLdError[];
  validatedTypes: string[];
};

type Node = Record<string, unknown>;

function isObj(v: unknown): v is Node {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function has(node: Node, key: string): boolean {
  const v = node[key];
  if (v == null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  if (Array.isArray(v)) return v.length > 0;
  return true;
}

/** Flatten @graph entries so we validate each typed node uniformly. */
function flatten(input: unknown): Node[] {
  const out: Node[] = [];
  const visit = (v: unknown) => {
    if (!v) return;
    if (Array.isArray(v)) return v.forEach(visit);
    if (!isObj(v)) return;
    if (Array.isArray(v["@graph"])) (v["@graph"] as unknown[]).forEach(visit);
    if (v["@type"]) out.push(v);
  };
  visit(input);
  return out;
}

function typeOf(node: Node): string {
  const t = node["@type"];
  if (typeof t === "string") return t;
  if (Array.isArray(t) && typeof t[0] === "string") return t[0];
  return "";
}

function validateNode(node: Node): JsonLdError | null {
  const t = typeOf(node);
  const missing: string[] = [];

  switch (t) {
    case "LocalBusiness": {
      if (!has(node, "name")) missing.push("name");
      if (!has(node, "url")) missing.push("url");
      if (!has(node, "address")) missing.push("address");
      break;
    }
    case "CollectionPage": {
      if (!has(node, "name")) missing.push("name");
      if (!has(node, "url")) missing.push("url");
      if (!has(node, "description")) missing.push("description");
      if (!has(node, "isPartOf")) missing.push("isPartOf");
      break;
    }
    case "SportsClub":
    case "SportsOrganization": {
      if (!has(node, "name")) missing.push("name");
      if (!has(node, "url")) missing.push("url");
      // address is optional but recommended; warn when neither address nor location given
      if (!has(node, "address") && !has(node, "location")) missing.push("address|location");
      break;
    }
    case "SportsEvent":
    case "Event": {
      if (!has(node, "name")) missing.push("name");
      if (!has(node, "startDate")) missing.push("startDate");
      if (!has(node, "location")) missing.push("location");
      if (!has(node, "eventStatus")) missing.push("eventStatus");
      break;
    }
    case "Person": {
      if (!has(node, "name")) missing.push("name");
      if (!has(node, "url")) missing.push("url");
      break;
    }
    case "BreadcrumbList": {
      const items = node["itemListElement"];
      if (!Array.isArray(items) || items.length === 0) {
        missing.push("itemListElement");
      } else {
        items.forEach((it, i) => {
          if (!isObj(it)) return missing.push(`itemListElement[${i}]`);
          if (!has(it, "position")) missing.push(`itemListElement[${i}].position`);
          if (!has(it, "name")) missing.push(`itemListElement[${i}].name`);
          if (!has(it, "item")) missing.push(`itemListElement[${i}].item`);
        });
      }
      break;
    }
    case "FAQPage": {
      const items = node["mainEntity"];
      if (!Array.isArray(items) || items.length === 0) {
        missing.push("mainEntity");
      } else {
        items.forEach((it, i) => {
          if (!isObj(it)) return missing.push(`mainEntity[${i}]`);
          if (!has(it, "name")) missing.push(`mainEntity[${i}].name`);
          const ans = (it as Node)["acceptedAnswer"];
          if (!isObj(ans) || !has(ans, "text")) {
            missing.push(`mainEntity[${i}].acceptedAnswer.text`);
          }
        });
      }
      break;
    }
    default:
      return null;
  }

  return missing.length ? { type: t, missing } : null;
}

/** Validate one or many JSON-LD graph objects. Strings are JSON-parsed. */
export function validateJsonLd(input: unknown | string): JsonLdValidationResult {
  let parsed: unknown = input;
  if (typeof input === "string") {
    try {
      parsed = JSON.parse(input);
    } catch (e) {
      return {
        ok: false,
        validatedTypes: [],
        errors: [{ type: "JSON", missing: ["valid-json"], detail: String(e) }],
      };
    }
  }

  const nodes = flatten(parsed);
  const errors: JsonLdError[] = [];
  const validatedTypes: string[] = [];
  for (const n of nodes) {
    const t = typeOf(n);
    if (t) validatedTypes.push(t);
    const err = validateNode(n);
    if (err) errors.push(err);
  }
  return { ok: errors.length === 0, errors, validatedTypes };
}

/** Extract every `<script type="application/ld+json">` payload from HTML. */
export function extractJsonLdBlocks(html: string): string[] {
  const out: string[] = [];
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) out.push(m[1].trim());
  return out;
}

export function validateHtmlJsonLd(html: string): JsonLdValidationResult {
  const blocks = extractJsonLdBlocks(html);
  const merged: JsonLdValidationResult = {
    ok: true,
    errors: [],
    validatedTypes: [],
  };
  if (blocks.length === 0) {
    return {
      ok: false,
      errors: [{ type: "Document", missing: ["application/ld+json"] }],
      validatedTypes: [],
    };
  }
  for (const b of blocks) {
    const r = validateJsonLd(b);
    merged.errors.push(...r.errors);
    merged.validatedTypes.push(...r.validatedTypes);
  }
  merged.ok = merged.errors.length === 0;
  return merged;
}
