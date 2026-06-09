/**
 * Admin-only: generate a hero image for an article via Lovable AI Gateway
 * and upload to the public `branding/article-hero/{slug}.png` path.
 * Returns the public URL the admin editor stores in articles.hero_url.
 */
import { createFileRoute } from "@tanstack/react-router";
import { supabaseAdmin } from "@/integrations/supabase/client.server";

async function isAdmin(token: string | null): Promise<boolean> {
  if (!token) return false;
  const { data: u } = await supabaseAdmin.auth.getUser(token);
  if (!u?.user) return false;
  const { data } = await supabaseAdmin.from("user_roles")
    .select("role").eq("user_id", u.user.id);
  return (data ?? []).some((r: any) => r.role === "admin");
}

export const Route = createFileRoute("/api/admin/generate-hero")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null;
        if (!(await isAdmin(token))) return new Response("Unauthorized", { status: 401 });

        const body = (await request.json().catch(() => null)) as
          | { slug: string; sport?: string; city?: string; country?: string; angle?: string }
          | null;
        if (!body?.slug) return new Response("Missing slug", { status: 400 });

        const key = process.env.LOVABLE_API_KEY;
        if (!key) return new Response("LOVABLE_API_KEY missing", { status: 500 });

        const prompt =
          `Editorial sports photography hero image for ILWIR Sports. ` +
          `Subject: ${body.sport ?? "athletes"} in ${body.city ?? "city"}${body.country ? `, ${body.country}` : ""}. ` +
          `${body.angle ?? ""} ` +
          `Style: obsidian black background, emerald and gold accents, dramatic stadium lighting, ` +
          `cinematic, premium, no text, no logos, 16:9 composition.`;

        const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: "openai/gpt-image-2",
            prompt,
            size: "1536x1024",
            quality: "low",
            n: 1,
          }),
        });
        if (!aiRes.ok) {
          const t = await aiRes.text().catch(() => "");
          return new Response(`AI gateway ${aiRes.status}: ${t.slice(0, 300)}`, { status: aiRes.status });
        }
        const json = await aiRes.json();
        const b64 = json?.data?.[0]?.b64_json;
        if (!b64) return new Response("AI returned no image", { status: 502 });

        const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const path = `article-hero/${body.slug}-${Date.now().toString(36)}.png`;
        const { error } = await supabaseAdmin.storage.from("branding")
          .upload(path, bytes, { contentType: "image/png", upsert: true });
        if (error) return new Response(`Upload failed: ${error.message}`, { status: 500 });

        const { data: pub } = supabaseAdmin.storage.from("branding").getPublicUrl(path);
        return Response.json({ url: pub.publicUrl, path });
      },
    },
  },
});
