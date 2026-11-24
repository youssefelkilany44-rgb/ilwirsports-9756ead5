import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireStaff, guardStaffError, STORE_ROLES } from "./_staff";
import { errorResult, jsonResult, supabaseServiceRole } from "./_admin";
import {
  fingerprintConfirmState, issueConfirmToken, redeemConfirmTokens, verifyConfirmToken,
} from "./_confirm-token";

const TOOL = "store_collection_drafts";
const InputDraft = z.object({
  slug: z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().trim().min(2).max(120),
  subtitle: z.string().trim().max(240).nullable().optional(),
  sort: z.number().int().min(0).max(9999).default(0),
}).strict();
type Draft = z.infer<typeof InputDraft>;

function normalizeDraft(draft: Draft) {
  return {
    slug: draft.slug,
    title: draft.title,
    subtitle: draft.subtitle ?? null,
    sort: draft.sort ?? 0,
    status: "draft" as const,
    publish_at: null,
    hero_url: null,
  };
}
const collectionSchema=z.object({
  id:z.string(),slug:z.string(),title:z.string(),subtitle:z.string().nullable(),
  sort:z.number().int(),status:z.enum(["draft","scheduled","published","archived"]),
  publish_at:z.string().nullable(),updated_at:z.string().nullable(),
}).strict();
const collectionOutput=z.union([
  z.object({schema_version:z.literal("1.0"),collections:z.array(collectionSchema).max(50),returned:z.number().int().nonnegative(),total:z.number().int().nonnegative(),next_offset:z.number().int().nullable(),authority:z.literal("store-admin.functions.listCollections")}).strict(),
  z.object({created:z.literal(false),existing:z.literal(true),collection:collectionSchema,message:z.string()}).strict(),
  z.object({schema_version:z.literal("1.0"),preview:InputDraft.extend({subtitle:z.string().nullable(),status:z.literal("draft"),publish_at:z.null(),hero_url:z.null()}),mutation:z.literal(false),confirmation_required:z.literal(true),confirm_token:z.string(),expires_in_seconds:z.literal(900)}).strict(),
  z.object({schema_version:z.literal("1.0"),created:z.literal(true),collection:collectionSchema,actor_user_id:z.string(),authority:z.literal("store-admin.functions.upsertCollection"),audit:z.discriminatedUnion("verified",[
    z.object({verified:z.literal(true),receipt_id:z.string(),action:z.string(),at:z.string()}).strict(),
    z.object({verified:z.literal(false),reason:z.enum(["audit_read_failed","no_receipt_found"])}).strict(),
  ]),next_step:z.string()}).strict(),
]);
function collectionResult(payload:unknown) {
  return jsonResult(collectionOutput.parse(payload),"collection_drafts");
}
function visibleCollection(row: Record<string, unknown>) {
  return collectionSchema.parse({
    id: row.id,
    slug: row.slug,
    title: row.title,
    subtitle: row.subtitle ?? null,
    sort: row.sort ?? 0,
    status: row.status,
    publish_at: row.publish_at ?? null,
    updated_at: row.updated_at ?? null,
  });
}

/**
 * Calls the exact TanStack server functions powering the React admin.
 * The backend performs its own bearer-token validation, role check and audit.
 * The adapter never writes a collection table directly or permits publication.
 */
export default defineTool({
  name: TOOL,
  title: "List collections and create a private collection draft",
  description:
    "Merchant staff. action=list calls the existing authorized admin collection service and returns bounded non-sensitive collection metadata. action=preview_create returns an actor/slug/content-bound 15-minute confirm_token, without writing. action=create_private_draft requires the token, fresh slug check and backend permission check; the backend forces status=draft and is responsible for persistence/audit. Never publishes, updates existing collections, adds external media or modifies products. A duplicate slug is not overwritten. Use a separate approved catalog publication workflow for going live.",
  inputSchema: {
    action: z.enum(["list", "preview_create", "create_private_draft"]),
    draft: InputDraft.optional(),
    confirm_token: z.string().max(512).optional(),
    limit: z.number().int().min(1).max(50).default(20),
    offset: z.number().int().min(0).max(10000).default(0),
    status: z.enum(["draft", "scheduled", "published", "archived"]).optional(),
  },
  outputSchema:{collection_drafts:collectionOutput},
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  handler: async ({ action, draft, confirm_token, limit, offset, status }, ctx) => {
    const guard = await requireStaff(ctx, STORE_ROLES);
    if (!guard.ok) return guardStaffError(guard);
    try {
      const { listCollections, upsertCollection } = await import("@/lib/store-admin.functions");
      const all = await listCollections();
      if (!Array.isArray(all)) return errorResult("Collection authority returned invalid data.", "backend_contract_error");

      if (action === "list") {
        const filtered = status ? all.filter((row) => row.status === status) : all;
        const first = offset ?? 0;
        const max = limit ?? 20;
        return collectionResult({
          schema_version: "1.0",
          collections: filtered.slice(first, first + max).map((row) => visibleCollection(row as Record<string, unknown>)),
          returned: Math.max(0, Math.min(max, filtered.length - first)),
          total: filtered.length,
          next_offset: first + max < filtered.length ? first + max : null,
          authority: "store-admin.functions.listCollections",
        });
      }
      if (!draft) return errorResult("draft fields are required.", "missing_draft");

      // The adapter is deliberately creation-only. It does not replace the admin
      // upsert service's role checks or expose its published/status mutation.
      const existing = all.find((row) => row.slug === draft.slug);
      if (existing) {
        if (existing.created_by === guard.userId &&
            existing.status === "draft" && existing.title === draft.title &&
            (existing.subtitle??null)===(draft.subtitle??null) &&
            (existing.sort??0)===(draft.sort??0) &&
            existing.hero_url==null && existing.publish_at==null) {
          return collectionResult({
            created: false,
            existing: true,
            collection: visibleCollection(existing as Record<string, unknown>),
            message: "A matching private draft already exists; no write occurred. Read its full admin history before another attempt.",
          });
        }
        return errorResult("This slug already belongs to another or changed collection; no write occurred.", "slug_conflict");
      }

      const payload = normalizeDraft(draft);
      const fingerprint = fingerprintConfirmState({ version: 1, payload });
      const target = `collection:${payload.slug}`;
      if (action === "preview_create") {
        const token = issueConfirmToken({
          actorId: guard.userId, tool: TOOL, target, fingerprint,
        });
        return collectionResult({
          schema_version: "1.0",
          preview: payload,
          mutation: false,
          confirmation_required: true,
          confirm_token: token,
          expires_in_seconds: 900,
        });
      }

      if (!confirm_token) return errorResult("Preview first and supply the confirmation token.", "confirm_token_required");
      const checked = verifyConfirmToken({
        token: confirm_token, actorId: guard.userId, tool: TOOL, target, fingerprint,
      });
      if (!checked.ok) return errorResult("The collection preview is expired, stale or invalid; request a new preview.", checked.code);
      const consumed = await redeemConfirmTokens(supabaseServiceRole(), {
        actorId: guard.userId, tool: TOOL,
        entries: [{ token: confirm_token, target, fingerprint }],
      });
      if (!consumed.ok) return errorResult("This confirmation is unavailable or has already been used; check the catalog before retrying.", consumed.code);

      // The React admin's existing server function is the single write
      // authority. It will enforce edit permission independently of the MCP.
      const created = await upsertCollection({ data: payload });
      if (!created || created.status !== "draft" || typeof created.id !== "string") {
        return errorResult("Collection authority returned an unexpected result; inspect the catalog before retrying.", "write_result_unverified");
      }

      const sb = supabaseServiceRole();
      const audit = await sb.from("admin_audit_log")
        .select("id,action,created_at")
        .eq("actor_id", guard.userId)
        .eq("target_table", "store_collections")
        .eq("target_id", created.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return collectionResult({
        schema_version: "1.0",
        created: true,
        collection: visibleCollection(created as Record<string, unknown>),
        actor_user_id: guard.userId,
        authority: "store-admin.functions.upsertCollection",
        audit: audit.error ? { verified: false, reason: "audit_read_failed" } :
          audit.data ? { verified: true, receipt_id: audit.data.id, action: audit.data.action, at: audit.data.created_at } :
          { verified: false, reason: "no_receipt_found" },
        next_step: "Private draft only. Collection publication requires the separately authorized deployment workflow.",
      });
    } catch {
      return errorResult("Collection authority unavailable; no automatic retry. Check the catalog before repeating a confirmed call.", "backend_unavailable");
    }
  },
});
