import type { ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { buildSessionReviewMcpLinks } from "@/lib/mcp/session-review-links";
import { buildReviewWhatsAppMessage } from "@/lib/session-review/copy";
import { formatMytLabel } from "@/lib/session-review/window";
import { requireStaff } from "./tools/_staff";
import type { supabaseForUser } from "./tools/_admin";

const uuid = z.string().uuid();
const timestamp = z
  .string()
  .max(40)
  .datetime({ offset: true })
  .refine((value) => Number.isFinite(Date.parse(value)));
const url = z.string().max(2048).url();
const slug = z
  .string()
  .max(500)
  .refine((value) => ![".", ".."].includes(value.trim()));
const articleState = z.enum(["pending", "live_noindex", "live_indexed", "private_draft", "none"]);
const PARTICIPANT_STATES = ["joined", "attended", "waitlist"] as const;
const STAFF_ROLES = ["admin", "super_admin", "moderator"] as const;

export const sessionReadInputShape = { session_id: uuid };
export const sessionReadInputSchema = z.object(sessionReadInputShape).strict();
export const sessionAccessRowSchema = z.object({ id: uuid, host_id: uuid });
export const sessionReviewRowSchema = sessionAccessRowSchema.extend({
  title: z.string().max(1000),
  slug: slug.nullable(),
  end_at: timestamp.nullable(),
  status: z.enum(["scheduled", "live", "completed", "cancelled"]),
});

export const sessionArticleOutputShape = {
  session_id: uuid,
  article_status: articleState,
  article_url: url.nullable(),
  index_reason: z.string().min(1).max(1000).nullable(),
  title: z.string().min(1).max(1000).nullable(),
  slug: slug.refine((value) => value.length > 0).nullable(),
  excerpt: z.string().min(1).max(10000).nullable(),
};
export const sessionArticleOutputSchema = z
  .object(sessionArticleOutputShape)
  .strict()
  .superRefine((value, ctx) => {
    const publicState = ["pending", "live_noindex", "live_indexed"].includes(value.article_status);
    const expectedUrl =
      publicState && value.slug?.trim()
        ? `${APP_ORIGIN}/blog/${encodeURIComponent(value.slug.trim())}`
        : null;
    if (
      value.article_url !== expectedUrl ||
      (expectedUrl !== null && new URL(expectedUrl).href !== expectedUrl)
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["article_url"],
        message: "Article URL does not match the canonical state and slug",
      });
    if ((value.article_status === "live_noindex") !== (value.index_reason !== null))
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["index_reason"],
        message: "Index reason does not match article state",
      });
  });

export const sessionReviewLinkOutputShape = {
  session_id: uuid,
  title: z.string().min(1).max(1000),
  slug: slug.nullable(),
  review_status: z.enum(["not_open", "open", "closed", "cancelled"]),
  review_url: url.nullable(),
  recap_url: url,
  article_status: z.enum(["not_yet", "ready_to_create"]),
  article_status_reason: z.string().min(1).max(200).nullable(),
  reviews_open_at: timestamp.nullable(),
  reviews_open_label: z.string().min(1).max(80).nullable(),
  whatsapp_text: z.string().min(1).max(3500).nullable(),
  whatsapp_url: z.string().max(16000).url().nullable(),
  message: z.string().min(1).max(300),
  og_image_url: url,
  article_url: url.nullable(),
  session_article_status: articleState,
};
export const sessionReviewLinkOutputSchema = z
  .object(sessionReviewLinkOutputShape)
  .strict()
  .superRefine((value, ctx) => {
    const invalid = (path: string, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    const links = buildSessionReviewMcpLinks({
      sessionId: value.session_id,
      slug: value.slug,
      verifiedReviewCount: 0,
    });
    if (
      value.review_url !== (value.review_status === "open" ? links.review_url : null) ||
      new URL(links.review_url).href !== links.review_url
    )
      invalid("review_url", "Review link does not match its state");
    if (value.recap_url !== links.recap_url) invalid("recap_url", "Invalid canonical recap link");
    if (value.og_image_url !== `${APP_ORIGIN}/api/og/session/${value.session_id}`)
      invalid("og_image_url", "Invalid canonical image link");
    if (value.reviews_open_label !== formatMytLabel(value.reviews_open_at))
      invalid("reviews_open_label", "Opening label does not match its timestamp");
    if ((value.article_status === "ready_to_create") !== (value.article_status_reason === null))
      invalid("article_status_reason", "Readiness reason does not match its state");
    const text =
      value.review_status === "open"
        ? buildReviewWhatsAppMessage({ title: value.title, reviewUrl: links.review_url })
        : null;
    if (
      value.whatsapp_text !== text ||
      value.whatsapp_url !== (text ? `https://wa.me/?text=${encodeURIComponent(text)}` : null)
    )
      invalid("whatsapp_url", "Share text and link do not match");
    if (
      ["private_draft", "none"].includes(value.session_article_status) &&
      value.article_url !== null
    )
      invalid("article_url", "Private or absent article has no public URL");
    if (value.article_url !== null) {
      try {
        const parsed = new URL(value.article_url);
        const prefix = APP_ORIGIN + "/blog/";
        const slug = value.article_url.startsWith(prefix)
          ? decodeURIComponent(value.article_url.slice(prefix.length))
          : "";
        if (
          !slug.trim() ||
          value.article_url !== prefix + encodeURIComponent(slug) ||
          parsed.href !== value.article_url ||
          parsed.search ||
          parsed.hash
        )
          invalid("article_url", "Invalid canonical article URL");
      } catch {
        invalid("article_url", "Invalid canonical article URL");
      }
    }
  });

const messages = {
  unauthenticated: "Sign in to read this session.",
  invalid_input: "A valid session identity is required.",
  session_not_found: "Session not found, or this account cannot read it.",
  forbidden: "Only the session host, an active participant, or authorized staff can read it.",
  role_check_failed: "Could not verify session access.",
  session_read_unavailable: "Session details could not be verified.",
  review_status_unavailable: "Could not verify the session's public review status.",
  article_read_unavailable: "Could not verify the session's story article.",
  read_incomplete: "Session read details could not be validated.",
} as const;
type SessionReadCode = keyof typeof messages;
const errorCode = z.enum([
  "unauthenticated",
  "invalid_input",
  "session_not_found",
  "forbidden",
  "role_check_failed",
  "session_read_unavailable",
  "review_status_unavailable",
  "article_read_unavailable",
  "read_incomplete",
]);
export const sessionReadErrorSchema = z
  .object({ code: errorCode, message: z.string().min(1).max(200) })
  .strict()
  .refine((value) => value.message === messages[value.code]);
export function sessionReadFailure(code: SessionReadCode) {
  const error = sessionReadErrorSchema.parse({ code, message: messages[code] });
  return {
    content: [{ type: "text" as const, text: `[${error.code}] ${error.message}` }],
    structuredContent: { error },
    isError: true as const,
  };
}

/** Verify context before constructing even the caller-scoped client. */
export function sessionReaderIdentity(ctx: ToolContext): string | null {
  try {
    if (ctx.isAuthenticated() !== true) return null;
    const identity = uuid.safeParse(ctx.getUserId());
    const token = ctx.getToken();
    return identity.success && typeof token === "string" && token.trim()
      ? identity.data.toLowerCase()
      : null;
  } catch {
    return null;
  }
}
export async function sessionReadAccess(
  ctx: ToolContext,
  sb: ReturnType<typeof supabaseForUser>,
  sessionId: string,
  userId: string,
  hostId: string,
): Promise<SessionReadCode | null> {
  if (hostId.toLowerCase() === userId) return null;
  let participationUnavailable = false;
  try {
    const result = await sb
      .from("session_participants")
      .select("session_id, user_id, status")
      .eq("session_id", sessionId)
      .eq("user_id", userId)
      .in("status", [...PARTICIPANT_STATES])
      .maybeSingle();
    if (result.error !== null) participationUnavailable = true;
    else if (result.data !== null) {
      const row = z
        .object({ session_id: uuid, user_id: uuid, status: z.enum(PARTICIPANT_STATES) })
        .safeParse(result.data);
      if (
        row.success &&
        row.data.session_id.toLowerCase() === sessionId.toLowerCase() &&
        row.data.user_id.toLowerCase() === userId
      )
        return null;
      participationUnavailable = true;
    }
  } catch {
    participationUnavailable = true;
  }
  // Staff membership is an independent authorization proof. An unavailable
  // participant lookup cannot authorize, but must not erase a valid staff role.
  try {
    const guard = await requireStaff(ctx, STAFF_ROLES);
    if (guard.ok !== true) {
      if (guard.code === "role_check_failed" || guard.code === "unauthenticated") return guard.code;
      return participationUnavailable ? "session_read_unavailable" : "forbidden";
    }
    const checked = z
      .object({ ok: z.literal(true), userId: uuid, role: z.enum(STAFF_ROLES) })
      .safeParse(guard);
    return checked.success && checked.data.userId.toLowerCase() === userId
      ? null
      : "role_check_failed";
  } catch {
    return "role_check_failed";
  }
}

function result<T extends Record<string, unknown> & { session_id: string }>(
  schema: z.ZodType<T>,
  payload: unknown,
  requestedSessionId: string,
) {
  try {
    const checked = schema.safeParse(payload);
    if (
      !checked.success ||
      checked.data.session_id.toLowerCase() !== requestedSessionId.toLowerCase()
    )
      return sessionReadFailure("read_incomplete");
    return {
      content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
      structuredContent: checked.data,
    };
  } catch {
    return sessionReadFailure("read_incomplete");
  }
}
export const sessionArticleResult = (payload: unknown, requestedId: string) =>
  result(sessionArticleOutputSchema, payload, requestedId);
export const sessionReviewLinkResult = (payload: unknown, requestedId: string) =>
  result(sessionReviewLinkOutputSchema, payload, requestedId);
