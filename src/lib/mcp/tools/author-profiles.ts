import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireAdmin, guardError, jsonResult, errorResult } from "./_admin";
import {
  authorProfileListSchema,
  authorProfileReadSchema,
  authorProfileMutationSchema,
  publicAuthorLookupSchema,
  publicAuthorProfileSchema,
} from "@/lib/article-author-profile";

const draftInput = z
  .object({
    request: authorProfileMutationSchema.refine(
      (request) => request.action === "create" || request.action === "save",
      "Draft operations only create or save a private revision.",
    ),
  })
  .strict();
const liveRequest = authorProfileMutationSchema.refine(
  (request) => request.action === "publish" || request.action === "archive",
  "Choose publish or archive for a signed live change.",
);
const previewInput = z.object({ request: liveRequest }).strict();
const confirmInput = previewInput.extend({ token: z.string().min(1).max(512) }).strict();
const receiptInput = z.object({ request: authorProfileMutationSchema }).strict();
const publicInput = z.object({ lookup: publicAuthorLookupSchema }).strict();

async function adminProfileOperation(
  ctx: ToolContext,
  key: string,
  operation: (actor: string) => Promise<unknown>,
) {
  const guard = await requireAdmin(ctx);
  if (!guard.ok) return guardError(guard);
  try {
    return jsonResult(await operation(guard.userId), key);
  } catch {
    return errorResult(
      "Author profile operation refused or unavailable. Reload the current profile and saved revision. Recover the exact request receipt before retrying an uncertain write.",
      "author_profile_refused",
    );
  }
}

export const listAuthorProfilesTool = defineTool({
  name: "store_list_author_profiles",
  title: "List editable author profiles",
  description:
    "Admin-only bounded author profile listing by slug prefix and cursor. Returns up to 25 identities, private draft names and revision pointers. A draft name is not an approved public byline; inspect the profile or its public projection before selecting an author.",
  inputSchema: authorProfileListSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "author_profiles", async (actor) =>
      (await import("@/lib/article-author-profile.server")).listAuthorProfiles(
        actor,
        authorProfileListSchema.parse(input),
      ),
    ),
});

export const getAuthorProfileTool = defineTool({
  name: "store_get_author_profile",
  title: "Inspect an author profile revision",
  description:
    "Admin-only read of an author profile, an exact saved revision or latest draft, and up to 25 history entries. Private drafts are not published credentials. Preserve canonical Yusuf Hatem identity, historical bylines and the existing founder portrait.",
  inputSchema: authorProfileReadSchema.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "author_profile", async (actor) =>
      (await import("@/lib/article-author-profile.server")).getAuthorProfile(
        actor,
        authorProfileReadSchema.parse(input),
      ),
    ),
});

export const saveAuthorProfileDraftTool = defineTool({
  name: "store_save_author_profile_draft",
  title: "Save a private author profile draft",
  description:
    "Admin-only create/save of a private author profile revision through the canonical service. Supply the complete strict draft, stable profile/request UUIDs and expected version. Optional expertise, education and other claims must be supplied by the owner; never invent them. This cannot publish or archive. Retry only the identical request or recover its receipt after an uncertain result.",
  inputSchema: draftInput.shape,
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "receipt", async (actor) =>
      (await import("@/lib/article-author-profile.server")).saveAuthorProfileDraft(
        actor,
        draftInput.parse(input).request,
      ),
    ),
});

export const previewAuthorProfileChangeTool = defineTool({
  name: "store_preview_author_profile_change",
  title: "Preview author profile publication or archive",
  description:
    "Admin-only read-only preview of publishing an exact saved revision or archiving an editable profile. Supply the expected version and stable request UUID. Publication needs approved=true and an explicit approval note; this records administrator approval, not independent credential verification. Returns the exact request and actor-bound confirmation token. Does not apply a live change.",
  inputSchema: previewInput.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "preview", async (actor) =>
      (await import("@/lib/article-author-profile.server")).previewAuthorProfileMutation(
        actor,
        previewInput.parse(input).request,
      ),
    ),
});

export const confirmAuthorProfileChangeTool = defineTool({
  name: "store_confirm_author_profile_change",
  title: "Confirm an approved author profile change",
  description:
    "Admin-only publish/archive through the canonical version-fenced service using the unchanged preview request and its signed one-use token. Do not alter the profile, revision, approval or actor between preview and confirm. The same actor/request/payload recovers its committed receipt without repeating a write. Archiving removes the public profile and retains history; protected seeded identities cannot be archived.",
  inputSchema: confirmInput.shape,
  annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "receipt", async (actor) => {
      const parsed = confirmInput.parse(input);
      return (await import("@/lib/article-author-profile.server")).confirmAuthorProfileMutation(
        actor,
        parsed.request,
        parsed.token,
      );
    }),
});

export const getAuthorProfileReceiptTool = defineTool({
  name: "store_get_author_profile_receipt",
  title: "Recover an author profile operation receipt",
  description:
    "Admin-only read-only recovery using the complete unchanged create/save/publish/archive request. Receipt authority binds the current actor, request UUID and exact payload. Null means no matching committed receipt was found; it is not permission to generate a new request or assume an uncertain write failed.",
  inputSchema: receiptInput.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "receipt", async (actor) =>
      (await import("@/lib/article-author-profile.server")).getAuthorProfileOperation(
        actor,
        receiptInput.parse(input).request,
      ),
    ),
});

export const readPublicAuthorProfileTool = defineTool({
  name: "store_read_public_author_profile",
  title: "Read an approved public author profile",
  description:
    "Admin-only lookup by canonical slug or exact historical byline. Returns only the approved public revision and public portrait, or null when absent, unpublished or archived. No private draft, approval note, actor, receipt or library asset ID is returned. Storage errors remain unavailable and do not imply an absent profile.",
  inputSchema: publicInput.shape,
  annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
  handler: (input, ctx) =>
    adminProfileOperation(ctx, "author_profile", async () =>
      publicAuthorProfileSchema
        .nullable()
        .parse(
          await (
            await import("@/lib/article-author-profile.server")
          ).readPublicAuthorProfile(publicInput.parse(input).lookup),
        ),
    ),
});

// Agent01 must compose policies AND register the actual tools before exposing this module.
export const authorProfileDomainModule = {
  domain: "merchant",
  version: "1.0.0",
  tools: (
    [
      {
        tool: listAuthorProfilesTool,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
        description: "List private author profile identities and revision pointers",
      },
      {
        tool: getAuthorProfileTool,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
        description: "Inspect an exact author profile revision and bounded history",
      },
      {
        tool: saveAuthorProfileDraftTool,
        risk: "reversible_write",
        confirmation: "none",
        idempotency: "operation_key",
        description: "Create or save a private author profile draft",
      },
      {
        tool: previewAuthorProfileChangeTool,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
        description: "Preview an exact approved author publication or archive",
      },
      {
        tool: confirmAuthorProfileChangeTool,
        risk: "reversible_write",
        confirmation: "signed_one_use",
        idempotency: "operation_key",
        description: "Confirm the exact signed publication or archive request",
      },
      {
        tool: getAuthorProfileReceiptTool,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
        description: "Recover an exact actor/request/payload receipt",
      },
      {
        tool: readPublicAuthorProfileTool,
        risk: "read",
        confirmation: "none",
        idempotency: "read_only",
        description: "Read only an approved public author projection",
      },
    ] as const
  ).map(
    (entry) =>
      ({
        ...entry,
        domain: "merchant",
        audience: ["admin", "super_admin"],
        enforcement: "handler",
        ownerLane: "agent3",
        version: "1.0.0",
      }) as const,
  ),
} as const;
