import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { APP_ORIGIN } from "@/lib/routes";
import { errorResult, jsonResult, supabaseForUser, supabaseServiceRole } from "./_admin";

export default defineTool({
  name: "get_session_review_link",
  title: "Get session review deep link & share card",
  description:
    "Returns the direct review deep link (/sessions/<id>/review), pre-filled WhatsApp share text, and OG card image URL for an authenticated host, participant, or staff member.",
  inputSchema: {
    session_id: z.string().uuid(),
  },
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  handler: async ({ session_id }, ctx) => {
    if (!ctx.isAuthenticated()) {
      return errorResult("Sign in to generate a session review link.", "unauthenticated");
    }

    const userId = ctx.getUserId() as string;
    const sb = supabaseServiceRole() ?? supabaseForUser(ctx);

    const { data: session, error: sessionErr } = await sb
      .from("sessions")
      .select("id, title, slug, host_id")
      .eq("id", session_id)
      .maybeSingle();

    if (sessionErr || !session) {
      return errorResult("Session not found.", "session_not_found");
    }

    const isHost = (session as any).host_id === userId;

    if (!isHost) {
      let authorized = false;

      try {
        const { data: part } = await sb
          .from("session_participants")
          .select("user_id, status")
          .eq("session_id", session_id)
          .eq("user_id", userId)
          .maybeSingle();
        if (part) authorized = true;
      } catch {
        // Ignore participant lookup failure if staff check succeeds
      }

      if (!authorized) {
        try {
          const userSb = supabaseForUser(ctx) ?? sb;
          if (typeof (userSb as any)?.rpc === "function") {
            const { data: isAdmin } = await (userSb as any).rpc("has_role", {
              _user_id: userId,
              _role: "admin",
            });
            const { data: isModerator } = await (userSb as any).rpc("has_role", {
              _user_id: userId,
              _role: "moderator",
            });
            if (isAdmin || isModerator) authorized = true;
          }
        } catch {
          // Ignore role check error
        }
      }

      if (!authorized) {
        return errorResult(
          "Only the session host, participants, or staff can get the session review link.",
          "forbidden",
        );
      }
    }

    const title = String((session as any).title ?? "this session").trim() || "this session";
    const slug = (session as any).slug ?? null;
    const review_url = `${APP_ORIGIN}/sessions/${session_id}/review`;
    const og_image_url = `${APP_ORIGIN}/api/og/session/${session_id}`;
    const whatsapp_text = `Thanks for playing ${title}! Share your honest session review: ${review_url}`;
    const whatsapp_url = `https://wa.me/?text=${encodeURIComponent(whatsapp_text)}`;

    return jsonResult({
      session_id,
      title,
      slug,
      review_url,
      whatsapp_text,
      whatsapp_url,
      og_image_url,
    });
  },
});
