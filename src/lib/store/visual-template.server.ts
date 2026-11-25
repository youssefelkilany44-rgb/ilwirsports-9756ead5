import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import { getPublicStoreClient } from "@/lib/store-public-client.server";
import { PUBLIC_PRODUCTS_VIEW, readPublicProductRows } from "@/lib/store-public-catalogue.server";
import { visualDocumentSchema, type VisualDocument } from "./visual-page";
import {
  TEMPLATE_ASSIGNMENTS_SLUG,
  templateEntitySchema,
  type TemplateEntity,
} from "./visual-template-input";
import { validateAssignableTemplate, validateTemplateContainer } from "./visual-template";
import { publicVisualDocument, visualSourceRequest, visualArticleSummary } from "./visual-sources";
import { readVisualCatalog } from "./visual-catalog.server";
import { readVisualArticles } from "./visual-articles.server";
import { readVisualCollections } from "./collection-release.server";

const db = supabaseAdmin as unknown as SupabaseClient;
type PublicProductIdentity = {
  id: string | null;
  slug: string | null;
  product_kind: string | null;
};
type TemplateState = {
  id: string;
  slug: string;
  kind: string;
  archived: boolean;
  draft_revision: number;
};
async function templateState(id: string): Promise<TemplateState> {
  const { data, error } = await db
    .from("store_visual_pages")
    .select("id,slug,kind,archived,draft_revision")
    .eq("id", id)
    .maybeSingle();
  if (error || !data || data.kind !== "template" || data.archived || /^qa(-|$)/.test(data.slug))
    throw new Error("visual_template_unavailable");
  return data as TemplateState;
}
async function pinnedDocument(id: string, revision: number) {
  await templateState(id);
  const { data, error } = await db
    .from("store_visual_page_revisions")
    .select("document")
    .eq("page_id", id)
    .eq("revision", revision)
    .maybeSingle();
  if (error || !data) throw new Error("visual_template_revision_unavailable");
  return validateAssignableTemplate(visualDocumentSchema.parse(data.document));
}
/** Safe entity checks use the same public catalog/article/collection boundaries as their routes. */
async function publicEntityIdentity(
  input: TemplateEntity,
): Promise<{ entityId: string | null } | null> {
  const entity = templateEntitySchema.parse(input);
  if (entity.kind === "public_page") return { entityId: null }; // Fixed allowlist; excludes store/home/auth/private routes.
  if (entity.kind === "product" || entity.kind === "digital_product") {
    const rows = await readPublicProductRows<PublicProductIdentity>((cols) =>
      getPublicStoreClient()
        .from(PUBLIC_PRODUCTS_VIEW)
        .select(cols)
        .eq("slug", entity.slug)
        .limit(1)
        .overrideTypes<PublicProductIdentity[], { merge: false }>(),
    );
    const row = rows.find((item) => item.slug === entity.slug);
    return row &&
      z.string().uuid().safeParse(row.id).success &&
      (entity.kind === "digital_product"
        ? row.product_kind === "digital_download"
        : row.product_kind !== "digital_download")
      ? { entityId: String(row.id) }
      : null;
  }
  if (entity.kind === "article") {
    const { data, error } = await db
      .from("articles")
      .select("id,slug,title,hero_url,excerpt,status,published_at,metadata")
      .eq("slug", entity.slug)
      .maybeSingle();
    if (error) throw new Error("visual_template_entity_unavailable");
    return data && z.string().uuid().safeParse(data.id).success && visualArticleSummary(data, false)
      ? { entityId: String(data.id) }
      : null;
  }
  if (entity.kind === "collection") {
    const row = (await readVisualCollections({ slugs: [entity.slug], latest: false })).find(
      (row) => row.slug === entity.slug,
    );
    return row && z.string().uuid().safeParse(row.id).success ? { entityId: row.id } : null;
  }
  const page = await (await import("./visual-page.server")).readLiveVisualPage(entity.slug);
  if (!page || page.kind === "template") return null;
  const { data, error } = await db
    .from("store_visual_pages")
    .select("id")
    .eq("slug", entity.slug)
    .eq("archived", false)
    .maybeSingle();
  if (error) throw new Error("visual_template_entity_unavailable");
  return data && z.string().uuid().safeParse(data.id).success
    ? { entityId: String(data.id) }
    : null;
}
export async function templateEntityIsPublic(input: TemplateEntity) {
  return !!(await publicEntityIdentity(input));
}
export async function resolveTemplateEntity(actor: string, input: TemplateEntity) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  const entity = templateEntitySchema.parse(input),
    identity = await publicEntityIdentity(entity);
  if (!identity) throw new Error("The selected entity is not currently public.");
  return { ...entity, ...identity };
}
async function projectTemplate(document: VisualDocument) {
  const doc = publicVisualDocument(validateAssignableTemplate(document));
  const products = visualSourceRequest(doc, "product"),
    articles = visualSourceRequest(doc, "article"),
    collections = visualSourceRequest(doc, "collection");
  const [productItems, articleItems, collectionItems] = await Promise.all([
    products.enabled ? readVisualCatalog(products.slugs, products.latest) : Promise.resolve([]),
    articles.enabled ? readVisualArticles(articles.slugs, articles.latest) : Promise.resolve([]),
    collections.enabled
      ? readVisualCollections({ slugs: collections.slugs, latest: collections.latest })
      : Promise.resolve([]),
  ]);
  return {
    document: doc,
    products: productItems,
    articles: articleItems,
    collections: collectionItems,
  };
}
async function releasedAssignments() {
  const { data, error } = await db.rpc("read_store_visual_page", {
    p_slug: TEMPLATE_ASSIGNMENTS_SLUG,
  });
  if (error) throw new Error("visual_templates_unavailable");
  if (!data) return null;
  if (data.kind !== "landing" || !Number.isSafeInteger(data.revision) || data.revision < 1)
    return null;
  const document = visualDocumentSchema.parse(data.document);
  validateTemplateContainer(TEMPLATE_ASSIGNMENTS_SLUG, data.kind, document);
  return { revision: data.revision as number, document };
}
/** Reads only an immutable published/scheduled assignment and its exact saved template revision. */
export async function readReleasedEntityTemplate(input: unknown) {
  const entity = templateEntitySchema.parse(input);
  try {
    const release = await releasedAssignments();
    const pin = release?.document.templateAssignments?.find(
      (row) => row.kind === entity.kind && row.slug === entity.slug,
    );
    if (!release || !pin) return null;
    const identity = await publicEntityIdentity(entity);
    if (!identity || identity.entityId !== pin.entityId) return null;
    const projected = await projectTemplate(
      await pinnedDocument(pin.templateId, pin.templateRevision),
    );
    const current = await releasedAssignments();
    const currentEntity = await publicEntityIdentity(entity);
    if (
      !current ||
      current.revision !== release.revision ||
      !currentEntity ||
      currentEntity.entityId !== pin.entityId
    )
      return null;
    await templateState(pin.templateId); // Archive/removal during the projection must not resurrect a layout.
    return {
      revision: release.revision,
      templateId: pin.templateId,
      templateRevision: pin.templateRevision,
      ...projected,
    };
  } catch {
    // An absent migration or optional layout failure preserves the existing entity journey.
    return null;
  }
}
export async function listVisualTemplates(
  actor: string,
  input: { offset: number; search: string },
) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  let query = db
    .from("store_visual_pages")
    .select("id,slug,kind,archived,draft_revision")
    .eq("kind", "template")
    .eq("archived", false)
    .order("slug")
    .range(input.offset, input.offset + 50);
  if (input.search) query = query.ilike("slug", input.search + "%");
  const { data, error } = await query;
  if (error) throw new Error("visual_templates_unavailable");
  const rows = (data ?? [])
    .slice(0, 50)
    .filter((row) => !/^qa(-|$)/.test(row.slug)) as TemplateState[];
  return { items: rows, nextOffset: (data ?? []).length > 50 ? input.offset + 50 : null };
}
export async function getVisualTemplate(actor: string, id: string, revision: number) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  return {
    templateId: id,
    templateRevision: revision,
    document: await pinnedDocument(id, revision),
  };
}
/** Staff previews the actual unsaved layout using precisely the public projection. */
export async function previewEntityTemplate(
  actor: string,
  input: { entity: TemplateEntity; entityId?: string | null; document: VisualDocument },
) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  const entity = templateEntitySchema.parse(input.entity),
    identity = await publicEntityIdentity(entity);
  if (!identity || (input.entityId !== undefined && identity.entityId !== input.entityId))
    throw new Error("The selected entity is not currently public or its identity changed.");
  return projectTemplate(input.document);
}
/** Enforced at both preview and confirmation; direct draft metadata cannot bypass it. */
export async function validateTemplatePins(
  actor: string,
  slug: string,
  kind: string,
  document: VisualDocument,
) {
  await assertStaff(actor, STORE_WRITE_ROLES);
  validateTemplateContainer(slug, kind, document);
  const checked = new Set<string>();
  for (const row of document.templateAssignments ?? []) {
    const entity = await publicEntityIdentity({ kind: row.kind, slug: row.slug });
    if (!entity || entity.entityId !== row.entityId)
      throw new Error("visual_template_entity_changed");
    const key = row.templateId + ":" + row.templateRevision;
    if (!checked.has(key)) {
      await pinnedDocument(row.templateId, row.templateRevision);
      checked.add(key);
    }
  }
}

export async function readReleasedProductTemplate(slug: string) {
  try {
    const rows = await readPublicProductRows<PublicProductIdentity>((cols) =>
      getPublicStoreClient()
        .from(PUBLIC_PRODUCTS_VIEW)
        .select(cols)
        .eq("slug", slug)
        .limit(1)
        .overrideTypes<PublicProductIdentity[], { merge: false }>(),
    );
    const row = rows.find((item) => item.slug === slug);
    if (!row) return null;
    const entity: TemplateEntity = {
      kind: row.product_kind === "digital_download" ? "digital_product" : "product",
      slug,
    };
    const result = await readReleasedEntityTemplate(entity);
    return { entity, template: result ? { ...result, entity } : null };
  } catch {
    return null;
  }
}
