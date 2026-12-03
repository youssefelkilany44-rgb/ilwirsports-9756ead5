/**
 * Ask ILWIR — shared action registry.
 *
 * Single source of truth for every capability we expose across surfaces:
 *   - ChatGPT MCP (via `run_ask_action`)
 *   - In-app floating pill / chat
 *   - Voice/avatar (layered on top of the chat surface)
 *   - In-app pointer walkthroughs (deep-linked from the same actions)
 *
 * Every action declares:
 *   - id, title, description (surfaced identically in both UIs)
 *   - Zod input schema (validated once, on every surface)
 *   - requiresConfirmation → enforced centrally; unconfirmed calls return a
 *     structured preview instead of mutating
 *   - execute({ ctx, input }) → performs the action against Supabase
 *   - deepLinkPath(input, result) → optional link the caller can open to
 *     resume the flow inside the app (walkthroughs, session pages, profile)
 *
 * IMPORTANT: this file contains NO network / Supabase imports so it can be
 * loaded from both server routes and client bundles cheaply. Executors
 * receive a pre-built Supabase client via `ctx.supabase`.
 */
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";

export type ActionContext = {
  supabase: SupabaseClient;
  userId: string | null;
  /** absolute base for deep links (e.g. https://ilwirsports.app). */
  appOrigin: string;
};

export type ActionResult<T = unknown> = {
  ok: boolean;
  code?: string;
  message?: string;
  data?: T;
  /** Present when the action can be resumed inside the app UI. */
  deep_link?: string | null;
  /** When requiresConfirmation and confirm=false. */
  preview?: {
    will_happen: string[];
    next_step: string;
  } | null;
};

export type ActionDef<TInput = any, TData = unknown> = {
  id: string;
  title: string;
  description: string;
  schema: z.ZodTypeAny;
  requiresConfirmation: boolean;
  /** Staff-only actions are hidden from non-staff listings AND refused at execute. */
  staffOnly?: boolean;
  /** Optional readable list of consequences (rendered in preview). */
  previewFor?: (input: TInput) => string[];
  /** Read persisted state and issue a bound confirmation without applying it. */
  prepareConfirmation?: (args: {
    ctx: ActionContext;
    input: TInput;
  }) => Promise<ActionResult<TData>>;
  execute: (args: { ctx: ActionContext; input: TInput }) => Promise<ActionResult<TData>>;
  /** Optional deep-link path (leading slash). */
  deepLinkPath?: (input: TInput, result: ActionResult<TData>) => string | null;
};

/* ---------------------------------------------------------------------- */
/*  Schemas                                                                */
/* ---------------------------------------------------------------------- */

const uuid = z.string().uuid();

const joinSchema = z.object({
  session_id: uuid,
  confirm: z.boolean().default(false),
});

const leaveSchema = z.object({
  session_id: uuid,
  confirm: z.boolean().default(false),
});

const updateContactSchema = z.object({
  phone: z.string().trim().optional().nullable(),
  gender: z.enum(["male", "female"]).optional().nullable(),
  city: z.string().trim().max(120).optional().nullable(),
  confirm: z.boolean().default(false),
});

const walkthroughSchema = z.object({
  walkthrough_id: z.enum([
    "create_session",
    "join_session",
    "check_in_qr",
    "update_profile",
    "find_mosque",
    "language_settings",
  ]),
  /** Optional target for context (e.g. session id when walking through join). */
  target_id: z.string().max(128).optional(),
});

const findSessionsSchema = z.object({
  sport: z.string().trim().max(60).optional(),
  city: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(10).default(5),
});

const profileSummarySchema = z.object({});

/* Spec 015 T043 — staff store-action schemas. Every mutating store action
   requires confirm=true (central gating) AND a staff role (checked in
   execute, so listing filters can never widen access). */

const storeDraftSchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  slug: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(8000).optional(),
  price_cents: z.number().int().min(0).optional(),
  confirm: z.boolean().default(false),
});

const storePriceStockSchema = z.object({
  product_id: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(120).optional(),
  price_cents: z.number().int().min(0).optional(),
  stock: z.number().int().min(0).optional(),
  variant_id: z.string().uuid().optional(),
  confirm: z.boolean().default(false),
});

const storePublishSchema = z.object({
  product_id: z.string().uuid().optional(),
  slug: z.string().trim().min(1).max(120).optional(),
  confirm: z.boolean().default(false),
  confirm_token: z.string().min(1).max(512).optional(),
});

/* ---------------------------------------------------------------------- */
/*  Actions                                                                */
/* ---------------------------------------------------------------------- */

export const joinSessionAction: ActionDef<z.infer<typeof joinSchema>> = {
  id: "join_session",
  title: "Join session",
  description: "Request a place or join the waitlist. Requires confirm=true.",
  schema: joinSchema,
  requiresConfirmation: true,
  previewFor: () => [
    "Ask the session to reserve a seat, or place you on its waitlist if full.",
    "Your QR check-in pass becomes available only when you're eligible.",
    "A paid session may require payment approval before check-in or chat.",
  ],
  execute: async ({ ctx, input }) => {
    if (!ctx.userId)
      return {
        ok: false,
        code: "unauthenticated",
        message: "Please sign in first.",
      };
    const { data: s, error: sessionError } = await ctx.supabase
      .from("sessions")
      .select("id, title, host_id, status, visibility")
      .eq("id", input.session_id)
      .maybeSingle();
    if (sessionError || !s) return { ok: false, code: "not_found", message: "Session not found." };
    if (!["scheduled", "live"].includes(String(s.status)))
      return {
        ok: false,
        code: "session_closed",
        message: "This session is closed or has ended.",
      };

    // runAskAction has already enforced confirm=true. Only join_session may
    // change participation: it locks the session, rechecks lifecycle, enforces
    // moderation/access/capacity and returns joined or waitlist atomically.
    const { data: status, error } = await ctx.supabase.rpc("join_session", {
      _session_id: input.session_id,
    });
    if (error) {
      const message = error.message ?? "";
      return {
        ok: false,
        code: /closed|ended/i.test(message)
          ? "session_closed"
          : /locked/i.test(message)
            ? "joins_locked"
            : /kicked|removed/i.test(message)
              ? "kicked"
              : "join_failed",
        message: "Couldn't join — please try from the app.",
      };
    }
    if (status !== "joined" && status !== "attended" && status !== "waitlist")
      return { ok: false, code: "join_failed", message: "Could not confirm your place." };
    return {
      ok: true,
      code: status === "waitlist" ? "waitlisted" : "joined",
      message:
        status === "waitlist"
          ? `You're on the waitlist for "${s.title}".`
          : `You're in "${s.title}". See you there.`,
      data: { session_id: input.session_id, status },
    };
  },
  deepLinkPath: (input) => `/sessions/${input.session_id}`,
};

export const leaveSessionAction: ActionDef<z.infer<typeof leaveSchema>> = {
  id: "leave_session",
  title: "Leave session",
  description: "Open the session page to leave safely and notify the waitlist.",
  schema: leaveSchema,
  requiresConfirmation: false,
  previewFor: () => [
    "Open the session page to leave via its checked server action.",
    "A vacated seat can promote the next waitlisted player.",
  ],
  execute: async ({ ctx, input }) => {
    if (!ctx.userId)
      return {
        ok: false,
        code: "unauthenticated",
        message: "Please sign in first.",
      };
    const { data: s } = await ctx.supabase
      .from("sessions")
      .select("id, title, host_id")
      .eq("id", input.session_id)
      .maybeSingle();
    if (!s) return { ok: false, code: "not_found", message: "Session not found." };
    if ((s as any).host_id === ctx.userId) {
      return {
        ok: false,
        code: "is_host",
        message: "Hosts can't leave — cancel from the app.",
      };
    }
    // The historical direct write used an invalid participant status and
    // skipped kicked-state protection and waitlist promotion. Do not invent a
    // weaker client-side fallback: leaveSession/cancelParticipation on the
    // session page is the authoritative flow until a dedicated leave RPC ships.
    return {
      ok: false,
      code: "continue_in_app",
      message: `Open "${s.title}" in the app to leave safely. No participation was changed.`,
    };
  },
  deepLinkPath: (input) => `/sessions/${input.session_id}`,
};

export const updateProfileContactAction: ActionDef<z.infer<typeof updateContactSchema>> = {
  id: "update_profile_contact",
  title: "Update contact info",
  description:
    "Update phone, gender, or city on the signed-in player's profile. Requires confirm=true.",
  schema: updateContactSchema,
  requiresConfirmation: true,
  previewFor: (input) => {
    const parts: string[] = [];
    if (input.phone !== undefined)
      parts.push("Update your phone number (verification will reset if it changes).");
    if (input.gender !== undefined) parts.push(`Set gender to ${input.gender ?? "unset"}.`);
    if (input.city !== undefined) parts.push(`Set city to ${input.city ?? "unset"}.`);
    return parts.length ? parts : ["No changes queued."];
  },
  execute: async ({ ctx, input }) => {
    if (!ctx.userId)
      return {
        ok: false,
        code: "unauthenticated",
        message: "Please sign in first.",
      };
    const updates: Record<string, unknown> = {};
    if (input.phone !== undefined) {
      updates.phone = input.phone && input.phone.length > 0 ? input.phone : null;
    }
    if (input.gender !== undefined) updates.gender = input.gender;
    if (input.city !== undefined)
      updates.city = input.city && input.city.length > 0 ? input.city : null;
    if (Object.keys(updates).length === 0) {
      return { ok: false, code: "no_changes", message: "Nothing to update." };
    }
    const { error } = await ctx.supabase.from("profiles").update(updates).eq("id", ctx.userId);
    if (error)
      return {
        ok: false,
        code: "update_failed",
        message: "Couldn't update your profile.",
      };
    return { ok: true, code: "updated", data: updates };
  },
  deepLinkPath: () => `/profile`,
};

export const startWalkthroughAction: ActionDef<z.infer<typeof walkthroughSchema>> = {
  id: "start_walkthrough",
  title: "Start walkthrough",
  description:
    "Start an in-app pointer walkthrough. Returns a deep link the app opens to trigger the guide.",
  schema: walkthroughSchema,
  requiresConfirmation: false,
  execute: async ({ input }) => {
    return {
      ok: true,
      code: "walkthrough_ready",
      data: {
        walkthrough_id: input.walkthrough_id,
        target_id: input.target_id ?? null,
      },
    };
  },
  deepLinkPath: (input) => {
    const target = input.target_id ? `?target=${encodeURIComponent(input.target_id)}` : "";
    return `/deep/walkthrough/${input.walkthrough_id}${target}`;
  },
};

/* ---------------------------------------------------------------------- */
/*  Staff store actions (Spec 015 T043)                                     */
/* ---------------------------------------------------------------------- */

const STORE_ACTION_ROLES = ["admin", "super_admin", "store_manager"] as const;

type StoreGuard =
  | { ok: true; userId: string }
  | { ok: false; code: "unauthenticated" | "role_check_failed" | "forbidden"; message: string };

async function requireStoreStaff(ctx: ActionContext): Promise<StoreGuard> {
  if (!ctx.userId)
    return { ok: false, code: "unauthenticated", message: "Please sign in first." };
  for (const role of STORE_ACTION_ROLES) {
    const { data, error } = await ctx.supabase.rpc("has_role", {
      _user_id: ctx.userId,
      _role: role,
    });
    if (error)
      return { ok: false, code: "role_check_failed", message: "Couldn't verify staff access." };
    if (data === true) return { ok: true, userId: ctx.userId };
  }
  return { ok: false, code: "forbidden", message: "Store actions are restricted to store staff." };
}

/** One clarifying question per call — never a multi-question interrogation. */
function askClarification(question: string): ActionResult {
  return { ok: false, code: "needs_clarification", message: question };
}

async function resolveStoreProduct(
  ctx: ActionContext,
  input: { product_id?: string; slug?: string },
): Promise<
  | { ok: true; product: { id: string; title: string | null } }
  | { ok: false; result: ActionResult }
> {
  if (!input.product_id && !input.slug) {
    return {
      ok: false,
      result: askClarification("Which product? Give me its name or product ID."),
    };
  }
  // Both callers run requireStoreStaff first. The caller's own credential holds no grant on the raw
  // catalogue table (migration 20260907040000), so the staff-authorised read uses the service client.
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const q = supabaseAdmin.from("products").select("id, title");
  const { data, error } = input.product_id
    ? await q.eq("id", input.product_id).maybeSingle()
    : await q.eq("slug", input.slug!).maybeSingle();
  if (error || !data)
    return {
      ok: false,
      result: { ok: false, code: "not_found", message: "Product not found." },
    };
  return { ok: true, product: data as { id: string; title: string | null } };
}

export const storeDraftProductAction: ActionDef<z.infer<typeof storeDraftSchema>> = {
  id: "store_draft_product",
  title: "Draft a product",
  description:
    "Staff only. Create an inactive product draft (never published, never visible). Requires confirm=true. Missing title/slug returns one clarifying question — never guesses.",
  schema: storeDraftSchema,
  requiresConfirmation: true,
  staffOnly: true,
  previewFor: (input) => [
    `Create an INACTIVE draft${input.title ? ` titled "${input.title}"` : ""}. It stays invisible until published through the normal flow.`,
  ],
  execute: async ({ ctx, input }) => {
    const guard = await requireStoreStaff(ctx);
    if (!guard.ok) return guard;
    const missing: string[] = [];
    if (!input.title) missing.push("a title");
    if (!input.slug) missing.push("a URL slug");
    if (missing.length)
      return askClarification(`To draft this product I need ${missing.join(" and ")}. What are they?`);
    const { createProductDraft } = await import("@/lib/store/product-authority.server");
    try {
      const row = (await createProductDraft(
        {
          title: input.title!,
          slug: input.slug!,
          ...(input.description ? { description: input.description } : {}),
          ...(input.price_cents !== undefined ? { price_cents: input.price_cents } : {}),
        },
        { supabase: ctx.supabase as never, userId: guard.userId },
      )) as { id?: string };
      return { ok: true, code: "drafted", data: { product_id: row?.id ?? null } };
    } catch (e) {
      return { ok: false, code: "draft_failed", message: e instanceof Error ? e.message : "Draft failed." };
    }
  },
  deepLinkPath: () => `/admin/store/products`,
};

export const storeUpdatePriceStockAction: ActionDef<z.infer<typeof storePriceStockSchema>> = {
  id: "store_update_price_stock",
  title: "Update price / stock",
  description:
    "Staff only. Update a product's price and/or variant stock via the product authority (audited). Requires confirm=true. Missing values return one clarifying question — never guesses a price.",
  schema: storePriceStockSchema,
  requiresConfirmation: true,
  staffOnly: true,
  previewFor: (input) => [
    input.price_cents !== undefined
      ? `Set the price to ${(input.price_cents / 100).toFixed(2)}.`
      : "Leave the price untouched.",
    input.stock !== undefined
      ? `Set stock to ${input.stock}${input.variant_id ? "" : " (single-variant products only; otherwise I will ask which variant)."}.`
      : "Leave stock untouched.",
  ],
  execute: async ({ ctx, input }) => {
    const guard = await requireStoreStaff(ctx);
    if (!guard.ok) return guard;
    if (input.price_cents === undefined && input.stock === undefined) {
      return askClarification("What should I set — a price, stock, or both? Give me the numbers.");
    }
    const resolved = await resolveStoreProduct(ctx, input);
    if (!resolved.ok) return resolved.result;
    const { updateProductDraft, setVariants } = await import(
      "@/lib/store/product-authority.server"
    );
    const actor = { supabase: ctx.supabase as never, userId: guard.userId };
    try {
      if (input.price_cents !== undefined) {
        await updateProductDraft({ id: resolved.product.id, price_cents: input.price_cents }, actor);
      }
      if (input.stock !== undefined) {
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: variants, error } = await supabaseAdmin
          .from("product_variants")
          .select("id, size, color, stock, price_cents")
          .eq("product_id", resolved.product.id);
        if (error) return { ok: false, code: "variants_read_failed", message: "Couldn't read variants." };
        const rows = (variants ?? []) as Array<Record<string, unknown>>;
        if (rows.length === 0)
          return {
            ok: false,
            code: "no_variants",
            message: "This product has no variants yet — add one in the admin dialog first.",
          };
        const target = input.variant_id
          ? rows.find((r) => r.id === input.variant_id)
          : rows.length === 1
            ? rows[0]
            : undefined;
        if (!target) {
          const labels = rows
            .map((r) => `${String(r.size ?? "?")}/${String(r.color ?? "?")}`)
            .join(", ");
          return askClarification(
            `This product has ${rows.length} variants (${labels}). Which one should carry stock ${input.stock}?`,
          );
        }
        await setVariants(
          {
            productId: resolved.product.id,
            variants: rows.map((r) =>
              r.id === (target as Record<string, unknown>).id ? { ...r, stock: input.stock } : r,
            ),
          },
          actor,
        );
      }
      return { ok: true, code: "updated", data: { product_id: resolved.product.id } };
    } catch (e) {
      return { ok: false, code: "update_failed", message: e instanceof Error ? e.message : "Update failed." };
    }
  },
  deepLinkPath: () => `/admin/store/products`,
};

async function prepareStorePublication({
  ctx,
  input,
}: {
  ctx: ActionContext;
  input: z.infer<typeof storePublishSchema>;
}): Promise<ActionResult> {
  const adminLink = absolutize(ctx.appOrigin, "/admin/store/products");
  try {
    const guard = await requireStoreStaff(ctx);
    if (!guard.ok) return guard;
    const resolved = await resolveStoreProduct(ctx, input);
    if (!resolved.ok) return resolved.result;
    const { previewProductPublication } = await import("@/lib/store/product-authority.server");
    const preview = await previewProductPublication(
      { productId: resolved.product.id },
      { supabase: ctx.supabase as never, userId: guard.userId },
    );
    return {
      ok: false,
      code: preview.publishable ? "confirmation_required" : "PUBLISH_NOT_READY",
      message: preview.publishable
        ? `Review ${preview.title ?? "this product"} and its payment methods before confirming publication. Open product management to continue: ${adminLink}`
        : `Not ready to publish: ${preview.reasons.join(", ")}. Fix the saved product, then request another preview: ${adminLink}`,
      data: {
        ...preview,
        confirmation_input: preview.confirm_token
          ? {
              product_id: preview.product_id,
              confirm: true,
              confirm_token: preview.confirm_token,
            }
          : null,
      },
      preview: {
        will_happen: [
          `Publish the saved product: ${preview.title ?? preview.product_id}.`,
          "Re-check the exact product, media and payment configuration shown by this preview.",
        ],
        next_step: preview.confirm_token
          ? "After approval, call store_publish_product with the returned product_id, confirm=true and confirm_token."
          : "Fix every reason, then request a fresh preview.",
      },
    };
  } catch (e) {
    const reasons = (e as { reasons?: string[] })?.reasons;
    return {
      ok: false,
      code: "publication_preview_unavailable",
      message: `${reasons?.join(", ") || (e instanceof Error ? e.message : "Publication preview is unavailable.")} Open product management: ${adminLink}`,
      data: { reasons: reasons ?? [] },
    };
  }
}

export const storePublishProductAction: ActionDef<z.infer<typeof storePublishSchema>> = {
  id: "store_publish_product",
  title: "Publish a product",
  description:
    "Staff only. Preview the saved product and effective payment methods, then publish with confirm=true and the signed confirm_token from that preview. Returns the durable receipt and current read-back separately.",
  schema: storePublishSchema,
  requiresConfirmation: true,
  staffOnly: true,
  prepareConfirmation: prepareStorePublication,
  previewFor: (input) => [
    "Re-check publish readiness on live state, then activate the product (visible to shoppers).",
    input.product_id ? `Product: ${input.product_id}.` : `Product: ${input.slug ?? "unresolved"}.`,
  ],
  execute: async ({ ctx, input }) => {
    // A legacy boolean cannot approve a publication whose state was never shown.
    if (input.confirm !== true || !input.confirm_token)
      return prepareStorePublication({ ctx, input });
    const guard = await requireStoreStaff(ctx);
    if (!guard.ok) return guard;
    const resolved = await resolveStoreProduct(ctx, input);
    if (!resolved.ok) return resolved.result;
    const { publishProduct } = await import("@/lib/store/product-authority.server");
    try {
      const result = await publishProduct(
        { productId: resolved.product.id, confirmToken: input.confirm_token },
        { supabase: ctx.supabase as never, userId: guard.userId },
      );
      const verified = result.read_back === "verified" && result.published === true;
      return {
        ok: true,
        code: verified ? "published" : `publication_committed_readback_${result.read_back}`,
        message: verified
          ? result.replayed
            ? "The earlier publication is recorded and the current product is verified live."
            : "Publication is recorded and the product is verified live."
          : result.read_back === "unavailable"
            ? "Publication is recorded, but the current product could not be verified. Retry with the same confirmation to check the receipt; do not create another publication."
            : "Publication is recorded, but the product changed afterwards. Review its current state before publishing again.",
        data: {
          product_id: resolved.product.id,
          published: result.published,
          committed_published: result.committed_published,
          changed: result.changed,
          committed_changed: result.committed_changed,
          replayed: result.replayed,
          audit_id: result.audit_id,
          read_back: result.read_back,
        },
      };
    } catch (e) {
      const reasons = (e as { reasons?: string[] })?.reasons;
      const confirmationCode = (e as { code?: unknown })?.code;
      const freshPreviewRequired =
        typeof confirmationCode === "string" &&
        [
          "confirm_token_stale",
          "confirm_token_invalid",
          "confirm_token_expired",
          "publication_confirmation_required",
        ].includes(confirmationCode);
      return {
        ok: false,
        code: reasons?.length
          ? "PUBLISH_NOT_READY"
          : typeof confirmationCode === "string"
            ? confirmationCode
            : "publication_not_verified",
        message:
          reasons?.length
            ? `Not ready to publish: ${reasons.join(", ")}.`
          : freshPreviewRequired
            ? `${confirmationCode}. Request a fresh preview before another publication. If an earlier submission has an unknown result, keep checking that original confirmation until its result is reconciled.`
            : confirmationCode === "STAFF_REQUIRED"
              ? "Staff access is required to review or confirm this publication."
              : `${e instanceof Error ? e.message : "Publication result unavailable."} Retry with the same confirmation to reconcile its result.`,
        data: { reasons: reasons ?? [] },
      };
    }
  },
  deepLinkPath: () => `/admin/store/products`,
};

/* ---------------------------------------------------------------------- */
/*  Registry + dispatcher                                                  */
/* ---------------------------------------------------------------------- */

export const findSessionsAction: ActionDef<z.infer<typeof findSessionsSchema>> = {
  id: "find_sessions",
  title: "Find sessions",
  description: "Return upcoming public ILWIR sessions the signed-in player can join.",
  schema: findSessionsSchema,
  requiresConfirmation: false,
  execute: async ({ ctx, input }) => {
    const nowIso = new Date().toISOString();
    let q = ctx.supabase
      .from("sessions")
      .select(
        "id, title, start_at, city, venue_name, fee_cents, currency, capacity, sports(name,slug)",
      )
      .gte("start_at", nowIso)
      .eq("visibility", "public")
      .neq("status", "cancelled")
      .order("start_at", { ascending: true })
      .limit(input.limit);
    if (input.city) q = q.ilike("city", `%${input.city}%`);
    const { data, error } = await q;
    if (error)
      return {
        ok: false,
        code: "sessions_read_failed",
        message: "Couldn't load sessions right now.",
      };
    let rows = (data ?? []) as any[];
    if (input.sport) {
      const s = input.sport.toLowerCase();
      rows = rows.filter(
        (r) => r.sports?.slug === s || (r.sports?.name ?? "").toLowerCase().includes(s),
      );
    }
    return {
      ok: true,
      code: "ok",
      data: { sessions: rows, count: rows.length },
    };
  },
  deepLinkPath: () => `/sessions`,
};

export const myProfileSummaryAction: ActionDef<z.infer<typeof profileSummarySchema>> = {
  id: "my_profile_summary",
  title: "My profile summary",
  description: "Return the signed-in player's display name, XP/level, and tier.",
  schema: profileSummarySchema,
  requiresConfirmation: false,
  execute: async ({ ctx }) => {
    if (!ctx.userId)
      return {
        ok: false,
        code: "unauthenticated",
        message: "Please sign in first.",
      };
    // `profiles.phone` is not readable through the Data API (PII revoked from
    // anon/authenticated) — read the owner's own number via the SECURITY
    // DEFINER RPC instead.
    const [{ data, error }, { data: sensitive }] = await Promise.all([
      ctx.supabase
        .from("profiles")
        .select("display_name, city")
        .eq("id", ctx.userId)
        .maybeSingle(),
      (ctx.supabase.rpc as any)("get_my_profile_sensitive_fields"),
    ]);
    if (error || !data)
      return {
        ok: false,
        code: "profile_read_failed",
        message: "Couldn't load your profile.",
      };
    const priv = Array.isArray(sensitive) ? (sensitive[0] as any) : (sensitive as any);
    return { ok: true, code: "ok", data: { ...data, phone: priv?.phone ?? null } };

  },
  deepLinkPath: () => `/profile`,
};

export const ASK_ACTIONS = {
  join_session: joinSessionAction,
  leave_session: leaveSessionAction,
  update_profile_contact: updateProfileContactAction,
  start_walkthrough: startWalkthroughAction,
  find_sessions: findSessionsAction,
  my_profile_summary: myProfileSummaryAction,
  store_draft_product: storeDraftProductAction,
  store_update_price_stock: storeUpdatePriceStockAction,
  store_publish_product: storePublishProductAction,
} as const satisfies Record<string, ActionDef<any, any>>;

export type AskActionId = keyof typeof ASK_ACTIONS;

/**
 * Staff actions are hidden unless the caller is staff. The execute path
 * re-checks the role independently, so a stale or forged list can never
 * widen access — hiding is UX, the guard is the boundary.
 */
export function listActions(includeStaffActions = false) {
  return Object.values(ASK_ACTIONS)
    .filter((a) => includeStaffActions || !a.staffOnly)
    .map((a) => ({
      id: a.id,
      title: a.title,
      description: a.description,
      requiresConfirmation: a.requiresConfirmation,
    }));
}

/* ---------------------------------------------------------------------- */
/*  026 T047 — role-scoped task recipes (display only)                     */
/* ---------------------------------------------------------------------- */

export type RecipeGroupId = "find_and_join" | "your_account" | "guided_walks" | "store_staff";

export type Recipe = {
  id: string;
  title: string;
  description: string;
  requiresConfirmation: boolean;
};

export type RecipeGroup = {
  id: RecipeGroupId;
  title: string;
  description: string;
  role: "player" | "staff";
  recipes: Recipe[];
};

/**
 * The grouping is **display only**. It decides what a surface shows, never
 * what a caller may do: `runAskAction` re-checks the role inside every staff
 * action's `execute`, so an id learned out of band — from an old client, the
 * MCP schema, or a screenshot — is refused on the same terms as one that was
 * never listed.
 */
const PLAYER_RECIPE_GROUPS: ReadonlyArray<{
  id: RecipeGroupId;
  title: string;
  description: string;
  actions: readonly AskActionId[];
}> = [
  {
    id: "find_and_join",
    title: "Find & join",
    description: "Real sessions and clubs, with a preview before anything is confirmed.",
    actions: ["find_sessions", "join_session", "leave_session"],
  },
  {
    id: "your_account",
    title: "Your account",
    description: "Your own profile and contact details — you confirm every change.",
    actions: ["my_profile_summary", "update_profile_contact"],
  },
  {
    id: "guided_walks",
    title: "Guided walks",
    description: "Step-by-step help for joining, checking in and hosting.",
    actions: ["start_walkthrough"],
  },
];

const STAFF_RECIPE_GROUP = {
  id: "store_staff" as RecipeGroupId,
  title: "Store (staff)",
  description: "Catalogue changes. Staff only, and every one needs an explicit confirm.",
  actions: ["store_draft_product", "store_update_price_stock", "store_publish_product"] as const,
};

function toRecipe(action: ActionDef<any, any>): Recipe {
  return {
    id: action.id,
    title: action.title,
    description: action.description,
    requiresConfirmation: action.requiresConfirmation,
  };
}

function resolveGroup(
  group: { id: RecipeGroupId; title: string; description: string; actions: readonly string[] },
  role: "player" | "staff",
): RecipeGroup {
  return {
    id: group.id,
    title: group.title,
    description: group.description,
    role,
    // Missing ids are dropped rather than thrown: a rename must not blank the
    // whole surface. A test asserts the list is complete, so a drop is caught
    // in CI instead of at runtime.
    recipes: group.actions
      .map((id) => (ASK_ACTIONS as Record<string, ActionDef<any, any> | undefined>)[id])
      .filter((a): a is ActionDef<any, any> => !!a)
      .map(toRecipe),
  };
}

/**
 * The recipe groups a caller may see. `isStaff` comes from the same role check
 * the listing already used; it is a display decision, not an authorization.
 */
export function recipeGroups(isStaff: boolean): RecipeGroup[] {
  const groups = PLAYER_RECIPE_GROUPS.map((g) => resolveGroup(g, "player"));
  if (isStaff) groups.push(resolveGroup(STAFF_RECIPE_GROUP, "staff"));
  return groups;
}

/** Every id the grouping covers — used by the completeness test. */
export function recipeActionIds(isStaff: boolean): string[] {
  return recipeGroups(isStaff).flatMap((g) => g.recipes.map((r) => r.id));
}

/**
 * Central dispatcher. Validates input, enforces confirm gating, calls
 * execute(), and attaches a deep_link. Never throws — always returns an
 * ActionResult so every surface can render errors the same way.
 */
export async function runAskAction(
  actionId: string,
  rawInput: unknown,
  ctx: ActionContext,
): Promise<ActionResult> {
  const action = (ASK_ACTIONS as Record<string, ActionDef | undefined>)[actionId];
  if (!action)
    return {
      ok: false,
      code: "unknown_action",
      message: `Unknown action: ${actionId}`,
    };

  const parsed = action.schema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    return {
      ok: false,
      code: "invalid_input",
      message: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
    };
  }
  const input = parsed.data as any;

  if (action.requiresConfirmation && input.confirm !== true) {
    if (action.prepareConfirmation) {
      const result = await action.prepareConfirmation({ ctx, input });
      const link = action.deepLinkPath ? action.deepLinkPath(input, result) : null;
      return { ...result, deep_link: link ? absolutize(ctx.appOrigin, link) : null };
    }
    return {
      ok: false,
      code: "confirmation_required",
      message: `Re-run "${action.id}" with confirm=true to apply.`,
      preview: {
        will_happen: action.previewFor?.(input) ?? ["This action will be applied."],
        next_step: `Call ${action.id} again with confirm=true.`,
      },
      deep_link: action.deepLinkPath
        ? absolutize(ctx.appOrigin, action.deepLinkPath(input, { ok: false }))
        : null,
    };
  }

  const result = await action.execute({ ctx, input });
  const link = action.deepLinkPath ? action.deepLinkPath(input, result) : null;
  return {
    ...result,
    deep_link: link ? absolutize(ctx.appOrigin, link) : null,
  };
}

function absolutize(origin: string, path: string | null): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const base = origin.replace(/\/$/, "");
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}
