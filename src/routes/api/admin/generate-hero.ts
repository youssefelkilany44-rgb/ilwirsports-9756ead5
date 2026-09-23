/**
 * Admin-only: queue + run hero image generation for an article.
 *
 * - POST claims the article's hero job atomically (UPDATE … WHERE status NOT
 *   IN ('processing')) so duplicate clicks / tabs get a 409 instead of two
 *   AI calls. Stale processing rows older than 5 minutes are reclaimable.
 * - GET returns the current job status so the editor can poll.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { hasAdminAuthority } from "@/lib/require-admin.server";

async function isAdmin(token: string | null): Promise<boolean> {
  if (!token) return false;
  const { data: u } = await supabaseAdmin.auth.getUser(token);
  if (!u?.user) return false;
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", u.user.id);
  return hasAdminAuthority((data ?? []).map((r: { role: string }) => r.role));
}

async function runHeroJob(opts: {
  id: string;
  slug: string;
  sport?: string;
  city?: string;
  country?: string;
  angle?: string;
  quality: "low" | "medium";
}) {
  const key = process.env.LOVABLE_API_KEY;
  if (!key) {
    await supabaseAdmin
      .from("articles")
      .update({
        hero_job_status: "failed",
        hero_job_error: "LOVABLE_API_KEY missing",
      })
      .eq("id", opts.id);
    return;
  }
  const prompt =
    `Editorial sports photography hero image for ILWIR Sports. ` +
    `Subject: ${opts.sport ?? "athletes"} in ${opts.city ?? "city"}${opts.country ? `, ${opts.country}` : ""}. ` +
    `${opts.angle ?? ""} ` +
    `Style: obsidian black background, emerald and gold accents, dramatic stadium lighting, ` +
    `cinematic, premium, no text, no logos, 16:9 composition.`;

  try {
    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai/gpt-image-2",
        prompt,
        size: "1536x1024",
        quality: opts.quality,
        n: 1,
      }),
    });
    if (!aiRes.ok)
      throw new Error(`AI gateway ${aiRes.status}: ${(await aiRes.text()).slice(0, 300)}`);
    const json = await aiRes.json();
    const b64 = json?.data?.[0]?.b64_json;
    if (!b64) throw new Error("AI returned no image");

    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const path = `article-hero/${opts.slug}-${Date.now().toString(36)}.png`;
    const { error } = await supabaseAdmin.storage
      .from("branding")
      .upload(path, bytes, { contentType: "image/png", upsert: true });
    if (error) throw new Error(`Upload failed: ${error.message}`);

    const { data: pub } = supabaseAdmin.storage.from("branding").getPublicUrl(path);
    await supabaseAdmin
      .from("articles")
      .update({
        hero_url: pub.publicUrl,
        hero_job_status: "completed",
        hero_job_error: null,
      })
      .eq("id", opts.id);
  } catch (e: any) {
    await supabaseAdmin
      .from("articles")
      .update({
        hero_job_status: "failed",
        hero_job_error: String(e?.message ?? e).slice(0, 500),
      })
      .eq("id", opts.id);
  }
}

export const Route = createFileRoute("/api/admin/generate-hero")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
        if (!(await isAdmin(token))) return new Response("Unauthorized", { status: 401 });
        const id = new URL(request.url).searchParams.get("id");
        if (!id) return new Response("Missing id", { status: 400 });
        const { data } = await supabaseAdmin
          .from("articles")
          .select("hero_job_status, hero_job_error, hero_job_started_at, hero_url")
          .eq("id", id)
          .maybeSingle();
        return Response.json(data ?? null);
      },
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
        if (!(await isAdmin(token))) return new Response("Unauthorized", { status: 401 });

        const body = (await request.json().catch(() => null)) as {
          id: string;
          slug: string;
          sport?: string;
          city?: string;
          country?: string;
          angle?: string;
          quality?: "low" | "medium";
        } | null;
        if (!body?.id || !body?.slug) return new Response("Missing id/slug", { status: 400 });

        // Atomic claim: only succeeds if not currently processing (or stale > 5min).
        const staleCutoff = new Date(Date.now() - 5 * 60_000).toISOString();
        const { data: claimed, error: claimErr } = await supabaseAdmin
          .from("articles")
          .update({
            hero_job_status: "processing",
            hero_job_started_at: new Date().toISOString(),
            hero_job_error: null,
          })
          .eq("id", body.id)
          .or(`hero_job_status.neq.processing,hero_job_started_at.lt.${staleCutoff}`)
          .select("id")
          .maybeSingle();
        if (claimErr) return new Response(claimErr.message, { status: 500 });
        if (!claimed)
          return Response.json(
            { status: "processing", message: "Already running" },
            { status: 409 },
          );

        // Run in background — Workers honor waitUntil via the response lifecycle.
        const work = runHeroJob({
          id: body.id,
          slug: body.slug,
          sport: body.sport,
          city: body.city,
          country: body.country,
          angle: body.angle,
          quality: body.quality ?? "low",
        });
        // @ts-ignore – ExecutionContext is provided at runtime on Cloudflare Workers
        const ctx = (globalThis as any).__cfCtx;
        if (ctx?.waitUntil) ctx.waitUntil(work);
        else void work;

        return Response.json({ status: "processing" }, { status: 202 });
      },
    },
  },
});
