/** Admin-only, request-bound generation with persisted lease fencing and stale retry. */
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { hasAdminAuthority } from "@/lib/require-admin.server";

const input = z.object({
  id: z.string().uuid(),
  slug: z
    .string()
    .min(1)
    .max(160)
    .regex(/^[a-z0-9-]+$/),
  sport: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  angle: z.string().max(1000).optional(),
  quality: z.enum(["low", "medium"]).default("low"),
});
const STALE_MS = 5 * 60_000;

async function authorized(request: Request) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) return null;
  const roles = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user.id);
  if (roles.error || !hasAdminAuthority((roles.data ?? []).map((r) => r.role))) return null;
  return supabaseAdmin;
}

export const Route = createFileRoute("/api/admin/generate-hero")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const db = await authorized(request);
        if (!db) return new Response("Unauthorized", { status: 401 });
        const parsed = z.string().uuid().safeParse(new URL(request.url).searchParams.get("id"));
        if (!parsed.success) return new Response("Invalid article id", { status: 400 });
        const result = await db
          .from("articles")
          .select("hero_job_status, hero_job_error, hero_job_started_at, hero_url")
          .eq("id", parsed.data)
          .maybeSingle();
        if (result.error) return new Response("Hero status unavailable", { status: 500 });
        const row = result.data;
        // Persist an abandoned lease as failed; an old request cannot overwrite this lease.
        if (
          row?.hero_job_status === "processing" &&
          (!row.hero_job_started_at || Date.parse(row.hero_job_started_at) < Date.now() - STALE_MS)
        ) {
          let update = db
            .from("articles")
            .update({
              hero_job_status: "failed",
              hero_job_error: "Image job expired. Retry generation.",
            })
            .eq("id", parsed.data)
            .eq("hero_job_status", "processing");
          update = row.hero_job_started_at
            ? update.eq("hero_job_started_at", row.hero_job_started_at)
            : update.is("hero_job_started_at", null);
          const saved = await update.select("id").maybeSingle();
          if (saved.error) return new Response("Could not expire hero job", { status: 500 });
          if (saved.data)
            return Response.json(
              {
                ...row,
                hero_job_status: "failed",
                hero_job_error: "Image job expired. Retry generation.",
              },
              { headers: { "Cache-Control": "no-store" } },
            );
        }
        return Response.json(row, { headers: { "Cache-Control": "no-store" } });
      },
      POST: async ({ request }) => {
        const db = await authorized(request);
        if (!db) return new Response("Unauthorized", { status: 401 });
        const parsed = input.safeParse(await request.json().catch(() => null));
        if (!parsed.success) return new Response("Invalid hero request", { status: 400 });
        const body = parsed.data;
        const started = new Date().toISOString();
        const cutoff = new Date(Date.now() - STALE_MS).toISOString();
        const claim = await db
          .from("articles")
          .update({
            hero_job_status: "processing",
            hero_job_started_at: started,
            hero_job_error: null,
          })
          .eq("id", body.id)
          .in("status", ["draft", "scheduled"])
          .or(
            `hero_job_status.is.null,hero_job_status.neq.processing,hero_job_started_at.lt.${cutoff},hero_job_started_at.is.null`,
          )
          .select("id")
          .maybeSingle();
        if (claim.error) return new Response("Hero job could not be claimed", { status: 500 });
        if (!claim.data)
          return Response.json(
            {
              status: "processing",
              message: "Already running or article is not an eligible draft",
            },
            { status: 409 },
          );
        const { runArticleHeroJob } = await import("@/lib/article-hero-job.server");
        const prompt = `Editorial sports photography for ILWIR SPORTS. ${body.sport ?? "Sports"} in ${body.city ?? "a sports venue"}${body.country ? `, ${body.country}` : ""}. ${body.angle ?? ""} Premium stadium lighting, no text, no logos, landscape composition. Every athlete wears compression bottoms fully covering the knees. Illustrative image, not a factual photograph of a particular session.`;
        try {
          // Await the task: waitUntil only provides a short post-response budget, not durable image execution.
          const status = await runArticleHeroJob(prompt, body.quality, {
            apiKey: process.env["LOVABLE_API_KEY"],
            fetch,
            isCurrent: async () => {
              const row = await db
                .from("articles")
                .select("id")
                .eq("id", body.id)
                .eq("hero_job_started_at", started)
                .eq("hero_job_status", "processing")
                .in("status", ["draft", "scheduled"])
                .maybeSingle();
              if (row.error) throw new Error("Hero lease could not be checked.");
              return Boolean(row.data);
            },
            upload: async (bytes) => {
              const path = `article-hero/${body.slug}-${crypto.randomUUID()}.png`;
              const stored = await db.storage
                .from("branding")
                .upload(path, bytes, { contentType: "image/png", upsert: false });
              if (stored.error || !stored.data?.path)
                throw new Error("Hero image could not be stored.");
              return db.storage.from("branding").getPublicUrl(stored.data.path).data.publicUrl;
            },
            finish: async (status, error, url) => {
              const saved = await db
                .from("articles")
                .update({
                  hero_job_status: status,
                  hero_job_error: error,
                  ...(url ? { hero_url: url } : {}),
                })
                .eq("id", body.id)
                .eq("hero_job_started_at", started)
                .eq("hero_job_status", "processing")
                .in("status", ["draft", "scheduled"])
                .select("id")
                .maybeSingle();
              if (saved.error) throw new Error("Hero job result could not be saved.");
              return Boolean(saved.data);
            },
          });
          return Response.json(
            { status },
            { status: status === "failed" ? 502 : status === "superseded" ? 409 : 200 },
          );
        } catch {
          return Response.json(
            {
              status: "failed",
              message: "Hero job result could not be saved. Check status before retrying.",
            },
            { status: 500 },
          );
        }
      },
    },
  },
});
