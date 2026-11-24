import { projectStoreNavigation, STORE_NAVIGATION_SLUG, navigationLinks } from "./store-navigation";
import { TEMPLATE_ASSIGNMENTS_SLUG } from "./visual-template-input";
import { publicVisualDocument } from "./visual-sources";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertStaff, STORE_WRITE_ROLES } from "@/lib/staff-guard.server";
import {
  issueConfirmToken,
  verifyConfirmToken,
  fingerprintConfirmState,
} from "@/lib/mcp/tools/_confirm-token";
import { canonicalJson } from "./mutation-protocol.server";
import { visualDocumentSchema, validatePublishablePage, pageSlug } from "./visual-page";
import {
  pageMutationSchema,
  livePageAction,
  type PageMutation,
  type PageState,
  type PageReceipt,
} from "./visual-page-input";

const db = supabaseAdmin as unknown as SupabaseClient;
const TOOL = "store_visual_page_mutate";
const fp = (r: PageMutation) => fingerprintConfirmState(canonicalJson(r));
const safeError = (error: { message?: string; code?: string } | null) => {
  if (!error) return;
  const msg = error.message ?? "";
  const known = [
    "visual_stale_version",
    "visual_idempotency_conflict",
    "visual_private_page",
    "visual_private_or_empty",
    "visual_schedule_future_required",
    "visual_archived",
    "visual_not_found",
    "visual_revision_not_found",
    "visual_forbidden",
  ];
  throw new Error(
    known.find((code) => msg.includes(code)) ??
      (error.code === "23505" ? "visual_slug_conflict" : "visual_storage_unavailable"),
  );
};
async function staff(actor: string, admin = false) {
  await assertStaff(actor, admin ? ["admin"] : STORE_WRITE_ROLES);
}
async function state(id: string) {
  const { data, error } = await db
    .from("store_visual_pages")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  safeError(error);
  if (!data) throw new Error("visual_not_found");
  return data as PageState;
}
async function document(id: string, revision: number) {
  const { data, error } = await db
    .from("store_visual_page_revisions")
    .select("document")
    .eq("page_id", id)
    .eq("revision", revision)
    .maybeSingle();
  safeError(error);
  if (!data) throw new Error("visual_revision_not_found");
  return visualDocumentSchema.parse(data.document);
}
export async function listVisualPages(actor: string, input: { offset: number; search: string }) {
  await staff(actor);
  let q = db
    .from("store_visual_pages")
    .select("*")
    .order("slug")
    .range(input.offset, input.offset + 50);
  if (input.search) q = q.ilike("slug", input.search + "%");
  const { data, error } = await q;
  safeError(error);
  const rows = (data ?? []) as PageState[];
  return { items: rows.slice(0, 50), nextOffset: rows.length > 50 ? input.offset + 50 : null };
}
export async function getVisualPage(actor: string, id: string) {
  await staff(actor);
  const page = await state(id);
  const { data, error } = await db
    .from("store_visual_page_revisions")
    .select("revision,created_at")
    .eq("page_id", id)
    .order("revision", { ascending: false })
    .limit(100);
  safeError(error);
  return {
    page,
    document: await document(id, page.draft_revision),
    history: (data ?? []) as { revision: number; created_at: string }[],
  };
}
async function validatePageTemplates(
  actor: string,
  request: PageMutation,
  before: PageState | null,
) {
  const doc =
    request.document ??
    (["restore", "publish", "schedule", "rollback"].includes(request.action) && before
      ? await document(before.id, request.targetRevision ?? before.draft_revision)
      : null);
  if (doc)
    await (
      await import("./visual-template.server")
    ).validateTemplatePins(
      actor,
      before?.slug ?? request.slug!,
      before?.kind ?? request.kind!,
      doc,
    );
}
export async function previewPageMutation(actor: string, input: unknown) {
  const request = pageMutationSchema.parse(input);
  await staff(actor, livePageAction(request.action));
  let before: PageState | null = null;
  if (request.action !== "create") {
    before = await state(request.id);
    if (before.version !== request.expected) throw new Error("visual_stale_version");
    if (before.archived && request.action !== "unarchive") throw new Error("visual_archived");
    if (["publish", "schedule", "rollback"].includes(request.action)) {
      if (before.kind === "template" || /^qa(-|$)/.test(before.slug))
        throw new Error("visual_private_page");
      const saved = validatePublishablePage(
        await document(before.id, request.targetRevision ?? before.draft_revision),
      );
      if (before.slug === STORE_NAVIGATION_SLUG) {
        if (
          before.kind !== "landing" ||
          navigationLinks(projectStoreNavigation(saved)).length === 0
        )
          throw new Error("Store navigation requires a visible header/footer link.");
      }
    }
    if (request.action === "restore") await document(before.id, request.targetRevision!);
  }
  if (
    request.action === "create" &&
    request.slug === STORE_NAVIGATION_SLUG &&
    request.kind !== "landing"
  )
    throw new Error("Store navigation uses a landing document.");
  await validatePageTemplates(actor, request, before);
  if (request.action === "schedule" && Date.parse(request.publishAt!) <= Date.now())
    throw new Error("visual_schedule_future_required");
  return {
    request,
    before,
    token: issueConfirmToken({
      actorId: actor,
      tool: TOOL,
      target: request.id,
      fingerprint: fp(request),
    }),
  };
}
export async function confirmPageMutation(
  actor: string,
  input: unknown,
  token: string,
): Promise<PageReceipt> {
  const request = pageMutationSchema.parse(input);
  await staff(actor, livePageAction(request.action));
  const verified = verifyConfirmToken({
    token,
    actorId: actor,
    tool: TOOL,
    target: request.id,
    fingerprint: fp(request),
  });
  if (!verified.ok) throw new Error(verified.code);
  const replay = await db
    .from("store_visual_page_receipts")
    .select("request_id")
    .eq("request_id", request.requestId)
    .eq("actor", actor)
    .maybeSingle();
  safeError(replay.error);
  // Let the RPC verify the original payload and return its immutable receipt on retry.
  if (!replay.data)
    await validatePageTemplates(
      actor,
      request,
      request.action === "create" ? null : await state(request.id),
    );
  const { data, error } = await db.rpc("mutate_store_visual_page", {
    p_actor: actor,
    p_id: request.id,
    p_expected: request.expected,
    p_request_id: request.requestId,
    p_action: request.action,
    p_slug: request.slug ?? null,
    p_kind: request.kind ?? null,
    p_document: request.document ?? null,
    p_target_revision: request.targetRevision ?? null,
    p_publish_at: request.publishAt ?? null,
  });
  safeError(error);
  if (!data?.page || data.request_id !== request.requestId)
    throw new Error("visual_receipt_missing");
  return data as PageReceipt;
}
export async function getVisualPageReceipt(actor: string, id: string) {
  await staff(actor);
  const { data, error } = await db
    .from("store_visual_page_receipts")
    .select("result")
    .eq("request_id", id)
    .eq("actor", actor)
    .maybeSingle();
  safeError(error);
  return (data?.result ?? null) as PageReceipt | null;
}
/** Public reads are constrained by the SQL revision projection, then validated again. */
export async function readLiveVisualPage(slug: string) {
  if (
    !pageSlug.safeParse(slug).success ||
    /^qa(-|$)/.test(slug) ||
    slug === TEMPLATE_ASSIGNMENTS_SLUG
  )
    return null;
  const { data, error } = await db.rpc("read_store_visual_page", { p_slug: slug });
  safeError(error);
  if (!data) return null;
  const parsed = visualDocumentSchema.safeParse(data.document);
  if (!parsed.success) return null;
  return {
    slug,
    kind: String(data.kind),
    revision: Number(data.revision),
    document: publicVisualDocument(parsed.data),
  };
}
