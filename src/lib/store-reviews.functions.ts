// Verified-buyer product reviews (paid orders + settled free claims).
//
// Trust model mirrors the app's "no QR, no points" ethos: only someone who
// actually bought or claimed the product (a settled order containing a variant
// of it) can leave a review. No order -> no review, so the wall can never fill
// with fabricated social proof.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { assertAdmin } from "@/lib/staff-guard.server";

const FULFILLED = ["paid", "packed", "shipped", "delivered"] as const;
const REVIEW_PHOTO_EXT = /^(jpe?g|png|webp)$/i;

export const submitProductReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        product_id: z.string().uuid(),
        order_id: z.string().uuid().optional().nullable(),
        rating: z.number().int().min(1).max(5),
        body: z.string().trim().max(1000).optional().nullable(),
        photo_url: z.string().url().max(2048).optional().nullable(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };

    // Verified-buyer gate: a settled order (paid or free claim) of this user
    // containing a variant whose product is the one being reviewed.
    const { data: bought, error: buyErr } = await supabaseAdmin
      .from("order_items")
      .select(
        "id, order_id, orders!inner(id, status, user_id, payment_mode, total_cents), product_variants!inner(product_id)",
      )
      .eq("orders.user_id", userId)
      .in("orders.status", FULFILLED)
      .eq("product_variants.product_id", data.product_id)
      .limit(10);

    if (buyErr) throw new Error("Couldn't verify your purchase — please try again.");
    if (!bought || bought.length === 0) {
      throw new Error("Only verified buyers or claimants can review this product.");
    }

    // [SEC-01] Restrict optional photo_url strictly to HTTPS + project Supabase origin + caller's own review-photos path + raster ext
    let safePhotoUrl: string | null = null;
    if (data.photo_url) {
      let parsed: URL;
      try {
        parsed = new URL(data.photo_url);
      } catch {
        throw new Error("Invalid review photo URL.");
      }
      const ownPrefix = `/storage/v1/object/public/store-assets/review-photos/${userId}/`;
      const expectedOrigin = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).origin : null;
      const validOrigin = expectedOrigin ? parsed.origin === expectedOrigin : parsed.hostname.endsWith(".supabase.co");
      if (
        parsed.protocol !== "https:" ||
        !validOrigin ||
        !parsed.pathname.startsWith(ownPrefix) ||
        !/\.(jpe?g|png|webp)$/i.test(parsed.pathname)
      ) {
        throw new Error("Invalid review photo URL.");
      }
      safePhotoUrl = parsed.toString();
    }

    const matchedRow =
      (data.order_id
        ? (bought as any[]).find((b) => b.order_id === data.order_id)
        : null) ?? (bought as any[])[0];
    const matchedOrder = matchedRow?.orders ?? {};
    const verifiedKind: "paid" | "free_claim" =
      matchedOrder.payment_mode === "free" || Number(matchedOrder.total_cents ?? 0) === 0
        ? "free_claim"
        : "paid";
    const isSandboxOrder = matchedOrder.payment_mode === "sandbox";

    // Check if this user already reviewed this product (for honest XP toast feedback)
    const { data: existing } = await (supabaseAdmin as any)
      .from("reviews")
      .select("id")
      .eq("product_id", data.product_id)
      .eq("user_id", userId)
      .maybeSingle();
    const isFirstReview = !existing?.id;

    const cleanBody = data.body?.trim() ? maskContact(data.body.trim()) : null;

    // One review per (product, user) — upsert via supabaseAdmin (client DML revoked in R167d).
    const fullPayload: Record<string, unknown> = {
      product_id: data.product_id,
      user_id: userId,
      rating: data.rating,
      body: cleanBody,
      photo_url: safePhotoUrl,
      order_id: matchedRow?.order_id ?? data.order_id ?? null,
      verified_kind: verifiedKind,
      updated_at: new Date().toISOString(),
    };

    const { error } = await (supabaseAdmin as any)
      .from("reviews")
      .upsert(fullPayload, { onConflict: "product_id,user_id" });

    if (error) throw new Error(error.message ?? "Couldn't save your review.");
    return {
      ok: true as const,
      xpAwarded: isFirstReview && !isSandboxOrder ? 10 : 0,
      verifiedKind,
    };
  });

export const getReviewPhotoUploadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        product_id: z.string().uuid(),
        ext: z
          .string()
          .regex(REVIEW_PHOTO_EXT, "Only JPEG, PNG, and WebP photos are allowed.")
          .default("jpg"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    const ext = data.ext.toLowerCase() === "jpeg" ? "jpg" : data.ext.toLowerCase();
    const path = `review-photos/${userId}/${data.product_id}-${Date.now()}.${ext}`;
    const { data: signed, error } = await supabaseAdmin.storage
      .from("store-assets")
      .createSignedUploadUrl(path);
    if (error || !signed) throw new Error(error?.message ?? "Couldn't prepare photo upload.");
    const { data: pub } = supabaseAdmin.storage.from("store-assets").getPublicUrl(path);
    return {
      signedUrl: signed.signedUrl,
      token: signed.token,
      path: signed.path,
      publicUrl: pub.publicUrl,
    };
  });

export const toggleReviewHelpful = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ review_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as { supabase: any; userId: string };
    const { data: existing } = await supabase
      .from("reviews_helpful_votes")
      .select("review_id")
      .eq("review_id", data.review_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (existing) {
      const { error } = await supabase
        .from("reviews_helpful_votes")
        .delete()
        .eq("review_id", data.review_id)
        .eq("user_id", userId);
      if (error) throw new Error(error.message ?? "Couldn't update vote.");
      return { voted: false as const };
    }

    const { error } = await supabase
      .from("reviews_helpful_votes")
      .insert({ review_id: data.review_id, user_id: userId });
    if (error) throw new Error(error.message ?? "Couldn't record helpful vote.");
    return { voted: true as const };
  });

function maskContact(text: string | null | undefined): string {
  if (!text) return "";
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/\b(?:\+?6?0|0)\d[\d\s-]{7,12}\b/g, "[redacted-phone]");
}

export type AdminProductReviewItem = {
  id: string;
  product_id: string;
  product_title: string;
  product_slug: string | null;
  user_id: string;
  author_name: string;
  rating: number;
  body: string | null;
  photo_url: string | null;
  verified_kind: "paid" | "free_claim";
  status: "visible" | "pending" | "hidden";
  admin_reply: string | null;
  replied_at: string | null;
  helpful_count: number;
  moderation_reason: string | null;
  created_at: string;
};

export const listAdminProductReviews = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        status: z.enum(["all", "visible", "pending", "hidden"]).optional().default("all"),
        rating: z.number().int().min(1).max(5).optional(),
        limit: z.number().int().min(1).max(100).optional().default(50),
      })
      .parse(d ?? {}),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);

    let q = (supabaseAdmin as any)
      .from("reviews")
      .select(
        "id, product_id, user_id, rating, body, photo_url, verified_kind, status, admin_reply, replied_at, helpful_count, moderation_reason, created_at, products:product_id(title, slug)",
      )
      .order("created_at", { ascending: false })
      .limit(data.limit);

    if (data.status !== "all") q = q.eq("status", data.status);
    if (data.rating) q = q.eq("rating", data.rating);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message ?? "Failed to load store product reviews.");

    // public.reviews.user_id references auth.users(id), not public.profiles(id) — batch lookup profiles cleanly
    const userIds = Array.from(
      new Set((rows ?? []).map((r: any) => r.user_id).filter(Boolean)),
    ) as string[];
    const profileById = new Map<string, string>();
    if (userIds.length > 0) {
      const { data: profs } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name")
        .in("id", userIds);
      for (const p of (profs ?? []) as any[]) {
        if (p?.id && p?.display_name) profileById.set(p.id, String(p.display_name));
      }
    }

    const items: AdminProductReviewItem[] = (rows ?? []).map((r: any) => ({
      id: r.id,
      product_id: r.product_id,
      product_title: r.products?.title ?? "Product",
      product_slug: r.products?.slug ?? null,
      user_id: r.user_id,
      author_name: profileById.get(r.user_id) ?? "ILWIR Member",
      rating: Number(r.rating) || 0,
      body: r.body ? maskContact(String(r.body)) : null,
      photo_url: r.photo_url ?? null,
      verified_kind: r.verified_kind === "free_claim" ? "free_claim" : "paid",
      status: (r.status as "visible" | "pending" | "hidden") ?? "visible",
      admin_reply: r.admin_reply ?? null,
      replied_at: r.replied_at ?? null,
      helpful_count: Number(r.helpful_count) || 0,
      moderation_reason: r.moderation_reason ?? null,
      created_at: r.created_at,
    }));

    return { items };
  });

export const moderateAdminProductReview = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        review_id: z.string().uuid(),
        action: z.enum(["hide", "restore", "reply"]),
        reason: z.string().trim().max(400).optional(),
        reply_text: z.string().trim().max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const { userId } = context as { userId: string };
    await assertAdmin(userId);

    const now = new Date().toISOString();
    let patch: Record<string, unknown>;
    if (data.action === "reply") {
      const reply = (data.reply_text ?? "").trim();
      if (reply.length < 2) throw new Error("Write a reply before saving.");
      patch = {
        admin_reply: reply,
        admin_reply_by: userId,
        replied_at: now,
        updated_at: now,
      };
    } else {
      const reason = (data.reason ?? "").trim();
      if (reason.length < 8) {
        throw new Error("Moderation reason must be at least 8 characters.");
      }
      patch = {
        status: data.action === "hide" ? "hidden" : "visible",
        moderation_reason: reason,
        moderated_at: now,
        updated_at: now,
      };
    }

    const { error } = await (supabaseAdmin as any)
      .from("reviews")
      .update(patch)
      .eq("id", data.review_id);
    if (error) throw new Error(error.message ?? "Moderation update failed.");

    try {
      await (supabaseAdmin as any).from("store_audit_log").insert({
        entity: "product_review",
        entity_id: data.review_id,
        action: `product_review_${data.action}`,
        actor: userId,
        after: patch,
      });
    } catch (auditErr) {
      console.warn("[moderateAdminProductReview] audit log failed", (auditErr as Error).message);
    }

    return { ok: true as const };
  });
