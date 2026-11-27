import { parse, type DefaultTreeAdapterMap } from "parse5";
import {
  shareCanonical,
  shareDestinations,
  shareImageProbeUrl,
  shareInputSchema,
  type ShareDiagnostic,
  type ShareInput,
} from "./share-contract";
import { readCappedResponseBody } from "@/lib/capped-response-body.server";
import { detectMediaMime } from "./media-library";
import { safeThemeMedia } from "./homepage-theme";
const HEAD_LIMIT = 512 * 1024;
const IMAGE_LIMIT = 8 * 1024 * 1024;
type HeadElement = DefaultTreeAdapterMap["element"];
function readShareHead(html: string): Record<string, string[]> | null {
  // HTML5 parsing handles raw-text elements, comments, quoted attributes and
  // template contents. Require an explicit, complete head in the source.
  const doc = parse(html, { sourceCodeLocationInfo: true, scriptingEnabled: true });
  const root = doc.childNodes.find((n): n is HeadElement => "tagName" in n && n.tagName === "html");
  const head = root?.childNodes.find(
    (n): n is HeadElement => "tagName" in n && n.tagName === "head",
  );
  if (!head?.sourceCodeLocation?.startTag || !head.sourceCodeLocation.endTag) return null;
  const start = head.sourceCodeLocation.startTag.endOffset,
    end = head.sourceCodeLocation.endTag.startOffset;
  const tags: Record<string, string[]> = {};
  for (const node of head.childNodes) {
    if (!("tagName" in node) || (node.tagName !== "meta" && node.tagName !== "link")) continue;
    // HTML5 may reparent metadata appearing after the explicit head. Only
    // accept tags actually authored between the source head boundaries.
    const location = node.sourceCodeLocation;
    if (!location || location.startOffset < start || location.endOffset > end) continue;
    const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value.slice(0, 2048)]));
    const keys =
      node.tagName === "link"
        ? attrs.rel?.toLowerCase() === "canonical"
          ? ["canonical"]
          : []
        : [
            ...new Set(
              [attrs.property, attrs.name]
                .filter((v): v is string => typeof v === "string")
                .map((v) => v.toLowerCase()),
            ),
          ];
    for (const key of keys) {
      const value = node.tagName === "link" ? attrs.href : attrs.content;
      if (value !== undefined && /^(canonical|robots|og:[a-z_:]+|twitter:[a-z_:]+)$/.test(key))
        (tags[key] ??= []).push(value);
    }
  }
  return tags;
}
export function inspectShareHead(html: string) {
  return readShareHead(html) ?? {};
}
async function boundedHead(response: Response) {
  if (!response.body) throw new Error("Missing response body.");
  const reader = response.body.getReader(),
    decoder = new TextDecoder();
  let text = "",
    size = 0,
    lastParsed = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        const tags = readShareHead(text + decoder.decode());
        if (tags) return tags;
        break;
      }
      const take = Math.min(value.byteLength, HEAD_LIMIT - size);
      text += decoder.decode(value.subarray(0, take), { stream: true });
      size += take;
      // Bound parser invocations even if the network sends tiny chunks.
      if (lastParsed === 0 || size - lastParsed >= 16384 || size === HEAD_LIMIT) {
        lastParsed = size;
        const tags = readShareHead(text);
        if (tags) return tags;
      }
      if (size === HEAD_LIMIT) throw new Error("HTML head exceeds limit.");
    }
    throw new Error("No complete HTML head.");
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
export async function checkShare(
  input: ShareInput,
  eligible: boolean,
  storageBase?: string,
  fetcher: typeof fetch = fetch,
): Promise<ShareDiagnostic> {
  const d = shareInputSchema.parse(input),
    canonical = shareCanonical(d);
  const result: ShareDiagnostic = {
    checkedAt: new Date().toISOString(),
    canonical,
    eligible,
    status: null,
    cache: null,
    title: null,
    description: null,
    image: null,
    imageStatus: null,
    imageType: null,
    issues: [],
    verified: false,
    links: null,
  };
  if (!eligible) {
    result.issues.push("Entity not eligible for public sharing.");
    return result;
  }
  const request = {
    redirect: "manual" as const,
    credentials: "omit" as const,
    signal: AbortSignal.timeout(12000),
    headers: { "User-Agent": "WhatsApp/2.24.24.78", accept: "text/html" },
  };
  try {
    const response = await fetcher(canonical, request);
    result.status = response.status;
    result.cache = response.headers.get("cf-cache-status");
    if (
      response.status !== 200 ||
      response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "text/html"
    ) {
      await response.body?.cancel().catch(() => undefined);
      result.issues.push("Canonical page is not directly accessible HTML.");
      return result;
    }
    const tags = await boundedHead(response),
      first = (k: string) => tags[k]?.[0] ?? null;
    result.title = first("og:title");
    result.description = first("og:description");
    if (first("canonical") !== canonical || first("og:url") !== canonical)
      result.issues.push("Canonical URL or og:url mismatch.");
    if (!result.title || !result.description || !first("og:type"))
      result.issues.push("Missing core Open Graph tags.");
    if (
      tags.robots?.some((v) => /\b(?:noindex|none)\b/i.test(v)) ||
      /\b(?:noindex|none)\b/i.test(response.headers.get("x-robots-tag") ?? "")
    )
      result.issues.push("Page declares noindex.");
    for (const key of [
      "canonical",
      "og:title",
      "og:description",
      "og:url",
      "og:image",
      "og:image:secure_url",
      "og:image:type",
      "og:type",
      "twitter:card",
      "twitter:title",
      "twitter:description",
      "twitter:image",
    ]) {
      if (new Set(tags[key] ?? []).size > 1) result.issues.push("Conflicting " + key + " values.");
    }
    const img = first("og:image"),
      secure = first("og:image:secure_url");
    if (!img || !safeThemeMedia(img) || !/^https:\/\//.test(img))
      result.issues.push("Missing or unsafe absolute OG image.");
    else {
      const trusted = shareImageProbeUrl(img, storageBase);
      if (!trusted)
        result.issues.push("Image origin/path is outside the verified public artwork allowlist.");
      else {
        result.image = trusted;
        const ir = await fetcher(trusted, {
          ...request,
          signal: AbortSignal.timeout(12000),
          headers: { ...request.headers, accept: "image/*" },
        });
        result.imageStatus = ir.status;
        result.imageType = ir.headers.get("content-type")?.split(";")[0].toLowerCase() ?? null;
        if (ir.status !== 200 || !result.imageType?.startsWith("image/")) {
          await ir.body?.cancel().catch(() => undefined);
          result.issues.push("OG image is not publicly accessible.");
        } else {
          const bytes = await readCappedResponseBody(ir, IMAGE_LIMIT);
          const mime = detectMediaMime(bytes);
          const avif =
            result.imageType === "image/avif" &&
            String.fromCharCode(...bytes.slice(4, 12)) === "ftypavif";
          if ((mime !== result.imageType && !avif) || bytes.length < 12)
            result.issues.push("OG image bytes do not match its media type.");
          const declared = first("og:image:type");
          if (declared && declared !== result.imageType)
            result.issues.push("Declared OG image type does not match HTTP.");
        }
      }
      if (secure && secure !== img)
        result.issues.push("OG secure image differs from the primary image.");
    }
    if (
      !["summary", "summary_large_image"].includes(first("twitter:card") ?? "") ||
      first("twitter:image") !== img ||
      first("twitter:title") !== result.title ||
      first("twitter:description") !== result.description
    )
      result.issues.push("X card metadata is missing or differs from Open Graph.");
    result.verified = result.issues.length === 0;
    if (result.verified && result.title)
      result.links = shareDestinations(d, result.title.replace(/\s*\|\s*ILWIR SPORTS$/i, ""));
  } catch {
    result.issues.push("Public preview fetch or bounded verification failed.");
  }
  return result;
}
export async function inspectStoreShare(actor: string, input: unknown) {
  const { assertStaff, STORE_WRITE_ROLES } = await import("@/lib/staff-guard.server");
  await assertStaff(actor, STORE_WRITE_ROLES);
  const d = shareInputSchema.parse(input);
  shareCanonical(d);
  let eligible = false;
  if (d.kind === "product") {
    const { getPublicStoreClient } = await import("@/lib/store-public-client.server");
    const { isPublicCatalogueEligible } = await import("@/lib/store-public-catalogue-eligibility");
    const { data, error } = await getPublicStoreClient()
      .from("store_public_products")
      .select("slug")
      .eq("slug", d.slug)
      .maybeSingle();
    if (error) throw new Error("Public catalogue unavailable.");
    eligible = data?.slug === d.slug && isPublicCatalogueEligible(data);
  } else if (d.kind === "page") {
    eligible = !!(await (await import("./visual-page.server")).readLiveVisualPage(d.slug));
  } else if (d.kind === "collection") {
    eligible = !!(
      await (
        await import("./collection-release.server")
      ).readVisualCollections({ slugs: [d.slug], latest: false })
    ).find((c) => c.slug === d.slug);
  } else {
    eligible = (
      await (await import("./visual-articles.server")).readVisualArticles([d.slug], false)
    ).some((a) => a.slug === d.slug);
  }
  return checkShare(d, eligible, process.env.SUPABASE_URL);
}
