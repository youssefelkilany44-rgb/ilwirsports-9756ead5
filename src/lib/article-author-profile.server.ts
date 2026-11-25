import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/require-admin.server";
import { canonicalJson } from "@/lib/store/mutation-protocol.server";
import { readVerifiedMediaAsset } from "@/lib/store/media-library.server";
import {
  issueConfirmToken,
  verifyConfirmToken,
  fingerprintConfirmState,
} from "@/lib/mcp/tools/_confirm-token";
import {
  AUTHOR_FOUNDER_PORTRAIT,
  AUTHOR_FOUNDER_ALIASES,
  authorProfileDraftSchema,
  authorPortraitSchema,
  authorProfileStateSchema,
  authorProfileRevisionSchema,
  authorProfileReadSchema,
  authorProfileListSchema,
  authorProfileMutationSchema,
  authorProfileReceiptSchema,
  publicAuthorLookupSchema,
  publicAuthorProfileSchema,
  authorProfileLiveAction,
  assertAuthorProfileIdentity,
  noAuthorPortrait,
  type AuthorPortrait,
  type AuthorProfileState,
  type AuthorProfileRevision,
  type AuthorProfileMutation,
  type AuthorProfileReceipt,
  type AuthorProfilePreview,
  type AuthorProfileEditorState,
  type AuthorProfileListItem,
} from "./article-author-profile";

const db = supabaseAdmin as unknown as SupabaseClient;
const TOOL = "store_author_profile_publish_archive";
const profileColumns =
  "id,slug,kind,seeded_key,draft_name,version,draft_revision,published_revision,published_at,archived_at";
const profileRowSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  kind: z.enum(["person", "organization"]),
  seeded_key: z.enum(["founder", "editorial"]).nullable(),
  draft_name: z.string(),
  version: z.number().int(),
  draft_revision: z.number().int(),
  published_revision: z.number().int().nullable(),
  published_at: z.string().nullable(),
  archived_at: z.string().nullable(),
});
const knownErrors = new Set([
  "author_profile_forbidden",
  "author_profile_invalid_request",
  "author_profile_invalid_document",
  "author_profile_invalid_portrait",
  "author_profile_invalid_approval",
  "author_profile_portrait_unavailable",
  "author_profile_portrait_changed",
  "author_profile_stale_version",
  "author_profile_not_found",
  "author_profile_revision_not_found",
  "author_profile_idempotency_conflict",
  "author_profile_alias_conflict",
  "author_profile_confirmation_required",
  "author_profile_protected_identity",
  "author_profile_organization_person_fields",
  "author_profile_duplicate_value",
  "author_profile_name_alias_required",
]);
function check(error: { message?: string; code?: string } | null): void {
  if (!error) return;
  const code = (error.message ?? "").match(/author_profile_[a-z_]+/)?.[0];
  throw new Error(
    code && knownErrors.has(code)
      ? code
      : error.code === "23505"
        ? "author_profile_identity_or_confirmation_conflict"
        : "author_profile_storage_unavailable",
  );
}
function stateFromRow(value: unknown): AuthorProfileState {
  const row = profileRowSchema.parse(value);
  return authorProfileStateSchema.parse({
    id: row.id,
    slug: row.slug,
    kind: row.kind,
    seededKey: row.seeded_key,
    version: row.version,
    draftRevision: row.draft_revision,
    publishedRevision: row.published_revision,
    publishedAt: row.published_at,
    archived: row.archived_at !== null,
  });
}
async function state(id: string): Promise<AuthorProfileState> {
  const { data, error } = await db
    .from("article_author_profiles")
    .select(profileColumns)
    .eq("id", id)
    .maybeSingle();
  check(error);
  if (!data) throw new Error("author_profile_not_found");
  return stateFromRow(data);
}
async function revision(id: string, number: number): Promise<AuthorProfileRevision> {
  const { data, error } = await db
    .from("article_author_profile_revisions")
    .select("revision,document,portrait,created_at")
    .eq("profile_id", id)
    .eq("revision", number)
    .maybeSingle();
  check(error);
  if (!data) throw new Error("author_profile_revision_not_found");
  return authorProfileRevisionSchema.parse({
    revision: data.revision,
    document: data.document,
    portrait: data.portrait,
    createdAt: data.created_at,
  });
}
const requestFingerprint = (request: AuthorProfileMutation) =>
  fingerprintConfirmState(canonicalJson(request));
function validateReceipt(value: unknown, request: AuthorProfileMutation): AuthorProfileReceipt {
  const receipt = authorProfileReceiptSchema.parse(value);
  if (
    receipt.id !== request.id ||
    receipt.requestId !== request.requestId ||
    receipt.action !== request.action
  ) {
    throw new Error("author_profile_receipt_mismatch");
  }
  return receipt;
}
async function receipt(
  actor: string,
  request: AuthorProfileMutation,
): Promise<AuthorProfileReceipt | null> {
  const { data, error } = await db
    .from("article_author_profile_receipts")
    .select("request_hash,request_payload,result")
    .eq("actor", actor)
    .eq("request_id", request.requestId)
    .maybeSingle();
  check(error);
  if (!data) return null;
  if (
    data.request_hash !== requestFingerprint(request) ||
    canonicalJson(data.request_payload) !== canonicalJson(request)
  ) {
    throw new Error("author_profile_idempotency_conflict");
  }
  return validateReceipt(data.result, request);
}
export async function listAuthorProfiles(
  actor: string,
  input: unknown,
): Promise<{
  items: AuthorProfileListItem[];
  nextCursor: string | null;
}> {
  await assertAdmin(actor);
  const request = authorProfileListSchema.parse(input);
  let query = db.from("article_author_profiles").select(profileColumns).order("slug").limit(26);
  if (request.search) query = query.like("slug", request.search + "%");
  if (request.cursor) query = query.gt("slug", request.cursor);
  const { data, error } = await query;
  check(error);
  const rows = z
    .array(profileRowSchema)
    .max(26)
    .parse(data ?? []);
  const items = rows
    .slice(0, 25)
    .map((row) => ({ profile: stateFromRow(row), name: row.draft_name }));
  return { items, nextCursor: rows.length > 25 ? items[24]!.profile.slug : null };
}
export async function getAuthorProfile(
  actor: string,
  input: unknown,
): Promise<AuthorProfileEditorState> {
  await assertAdmin(actor);
  const request = authorProfileReadSchema.parse(input);
  const profile = await state(request.id);
  const selected = await revision(profile.id, request.revision ?? profile.draftRevision);
  assertAuthorProfileIdentity(profile, selected.document, selected.portrait);
  const { data, error } = await db
    .from("article_author_profile_revisions")
    .select("revision,created_at")
    .eq("profile_id", profile.id)
    .order("revision", { ascending: false })
    .limit(25);
  check(error);
  const rows = z
    .array(z.object({ revision: z.number().int().positive(), created_at: z.string() }))
    .max(25)
    .parse(data ?? []);
  return {
    profile,
    revision: selected,
    history: rows.map((row) => ({ revision: row.revision, createdAt: row.created_at })),
  };
}
async function portraitForDraft(
  actor: string,
  profile: Pick<AuthorProfileState, "slug" | "kind" | "seededKey">,
  document: z.infer<typeof authorProfileDraftSchema>,
): Promise<AuthorPortrait> {
  assertAuthorProfileIdentity(profile, document);
  if (profile.seededKey === "founder")
    return {
      source: "legacy",
      url: AUTHOR_FOUNDER_PORTRAIT,
      assetId: null,
      sha256: null,
      mime: "image/jpeg",
    };
  if (!document.portraitAssetId) return { ...noAuthorPortrait };
  const asset = await readVerifiedMediaAsset(actor, document.portraitAssetId);
  const portrait = authorPortraitSchema.parse({
    source: "library",
    url: asset.publicUrl,
    assetId: asset.id,
    sha256: asset.sha256,
    mime: asset.mime,
  });
  assertAuthorProfileIdentity(profile, document, portrait);
  return portrait;
}
async function commit(
  actor: string,
  request: AuthorProfileMutation,
  portrait: AuthorPortrait | null,
  nonce: string | null,
): Promise<AuthorProfileReceipt> {
  const { data, error } = await db.rpc("mutate_article_author_profile", {
    p_actor: actor,
    p_request: request,
    p_request_hash: requestFingerprint(request),
    p_portrait: portrait,
    p_confirm_nonce: nonce,
  });
  check(error);
  return validateReceipt(data, request);
}
export async function saveAuthorProfileDraft(
  actor: string,
  input: unknown,
): Promise<AuthorProfileReceipt> {
  await assertAdmin(actor);
  const request = authorProfileMutationSchema.parse(input);
  if (request.action !== "create" && request.action !== "save")
    throw new Error("author_profile_confirmation_required");
  const existing = await receipt(actor, request);
  if (existing) return existing;
  const profile =
    request.action === "create"
      ? { slug: request.slug, kind: request.kind, seededKey: null }
      : await state(request.id);
  if ("version" in profile && profile.version !== request.expectedVersion)
    throw new Error("author_profile_stale_version");
  const portrait = await portraitForDraft(actor, profile, request.document);
  return commit(actor, request, portrait, null);
}
async function livePlan(actor: string, request: AuthorProfileMutation) {
  if (!authorProfileLiveAction(request.action)) throw new Error("author_profile_invalid_request");
  const profile = await state(request.id);
  if (profile.version !== request.expectedVersion) throw new Error("author_profile_stale_version");
  if (request.action === "archive") {
    if (profile.seededKey) throw new Error("author_profile_protected_identity");
    return { profile, revision: null, portrait: null };
  }
  if (request.action !== "publish") throw new Error("author_profile_invalid_request");
  if (/^qa(-|$)/.test(profile.slug)) throw new Error("author_profile_invalid_approval");
  const selected = await revision(profile.id, request.targetRevision);
  assertAuthorProfileIdentity(profile, selected.document, selected.portrait);
  const portrait = await portraitForDraft(actor, profile, selected.document);
  if (canonicalJson(portrait) !== canonicalJson(selected.portrait))
    throw new Error("author_profile_portrait_changed");
  return { profile, revision: selected, portrait };
}
const planFingerprint = (request: AuthorProfileMutation, selected: AuthorProfileRevision | null) =>
  fingerprintConfirmState(canonicalJson({ request, revision: selected }));
export async function previewAuthorProfileMutation(
  actor: string,
  input: unknown,
): Promise<AuthorProfilePreview> {
  await assertAdmin(actor);
  const request = authorProfileMutationSchema.parse(input);
  if (await receipt(actor, request)) throw new Error("author_profile_already_committed");
  const plan = await livePlan(actor, request);
  return {
    request,
    profile: plan.profile,
    revision: plan.revision,
    token: issueConfirmToken({
      actorId: actor,
      tool: TOOL,
      target: request.id,
      fingerprint: planFingerprint(request, plan.revision),
    }),
    approvalMeaning:
      "An authenticated administrator approves this saved revision; this is not external credential verification.",
  };
}
export async function confirmAuthorProfileMutation(
  actor: string,
  input: unknown,
  token: string,
): Promise<AuthorProfileReceipt> {
  await assertAdmin(actor);
  const request = authorProfileMutationSchema.parse(input);
  if (!authorProfileLiveAction(request.action)) throw new Error("author_profile_invalid_request");
  // A committed actor/request result survives expiry, later edits and asset archival.
  // Returning it is read-only recovery; any new mutation still needs a fresh valid signature.
  const existing = await receipt(actor, request);
  if (existing) return existing;
  const plan = await livePlan(actor, request);
  const verified = verifyConfirmToken({
    token,
    actorId: actor,
    tool: TOOL,
    target: request.id,
    fingerprint: planFingerprint(request, plan.revision),
  });
  if (!verified.ok) throw new Error(verified.code);
  return commit(actor, request, plan.portrait, verified.nonce);
}
export async function getAuthorProfileOperation(
  actor: string,
  input: unknown,
): Promise<AuthorProfileReceipt | null> {
  await assertAdmin(actor);
  return receipt(actor, authorProfileMutationSchema.parse(input));
}
/** One SQL snapshot joins the exact approved pointer; no drafts, notes, actors or media IDs escape. */
export async function readPublicAuthorProfile(input: unknown) {
  const request = publicAuthorLookupSchema.parse(input);
  const { data, error } = await db.rpc("read_article_author_profile", {
    p_slug: "slug" in request ? request.slug : null,
    p_byline: "byline" in request ? request.byline : null,
  });
  check(error);
  if (data === null) return null;
  const parsed = publicAuthorProfileSchema.safeParse(data);
  if (!parsed.success) return null;
  const profile = parsed.data;
  if (
    /^qa(-|$)/.test(profile.slug) ||
    (profile.kind === "organization" &&
      (profile.role || profile.education.length || profile.languages.length))
  )
    return null;
  if (
    ("slug" in request && profile.slug !== request.slug) ||
    ("byline" in request && !profile.aliases.includes(request.byline))
  )
    return null;
  if (
    profile.slug === "yusuf-hatem" &&
    (profile.kind !== "person" ||
      profile.name !== "Yusuf Hatem" ||
      canonicalJson(profile.aliases) !== canonicalJson(AUTHOR_FOUNDER_ALIASES) ||
      profile.portraitUrl !== AUTHOR_FOUNDER_PORTRAIT)
  )
    return null;
  if (
    profile.slug === "ilwir-editorial" &&
    (profile.kind !== "organization" ||
      profile.name !== "ILWIR Editorial" ||
      canonicalJson(profile.aliases) !== '["ILWIR Editorial"]' ||
      profile.portraitUrl !== null)
  )
    return null;
  return profile;
}
