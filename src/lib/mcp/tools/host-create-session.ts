import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import {
  fingerprintPublishState,
  issuePublishConfirmToken,
  verifyPublishConfirmToken,
} from "./_store-publish-confirm";
import { mapsUrl } from "@/lib/geocode.server";

/**
 * Spec 017 FR-017-20 — create a session from chat, step by step.
 *
 *   1. host_search_venue  → user confirms "Is this the location?"
 *   2. host_upload_payment_qr (only if fee > 0)
 *   3. host_create_session WITHOUT confirm_token → a preview card + token
 *   4. user says yes → host_create_session again WITH the same fields + token
 *
 * The write goes through createSessionCore with the USER's own token, so the
 * app's rules apply unchanged (fee needs a QR, host cap, club rights, sport
 * settings, hooks). The token binds the exact fields + the caller, so a
 * changed field or another user cannot reuse a preview.
 */
const isoDate = z
  .string()
  .max(40)
  .refine((s) => !Number.isNaN(Date.parse(s)), "Use an ISO 8601 date-time, e.g. 2026-10-09T20:30:00+08:00");

const Fields = {
  title: z.string().trim().min(3).max(120),
  sport: z.string().trim().max(60).optional().describe("Sport name or slug, e.g. 'futsal'."),
  start_at: isoDate,
  end_at: isoDate.optional(),
  capacity: z.number().int().min(2).max(200),
  venue_name: z.string().trim().max(200),
  venue_address: z.string().trim().max(500).optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  venue_type: z.enum(["indoor", "outdoor"]).optional(),
  fee_myr: z.number().min(0).max(1000).default(0).describe("Per-player fee in MYR. 0 = free."),
  payment_qr_url: z.string().url().max(2048).optional().describe("From host_upload_payment_qr. Required when fee_myr > 0."),
  description: z.string().trim().max(2000).optional(),
  visibility: z.enum(["public", "private", "club", "unlisted"]).optional(),
  min_skill: z.enum(["beginner", "intermediate", "advanced", "pro"]).optional(),
  gender: z.enum(["any", "male", "female"]).optional(),
  club_id: z.string().uuid().optional(),
};

export default defineTool({
  name: "host_create_session",
  title: "Host: create a session (guided)",
  description:
    "Create a new ILWIR session. Follow the steps: (1) host_search_venue and get the user's 'yes, that's the location'; (2) if fee_myr > 0, host_upload_payment_qr first — a paid session without a verified DuitNow QR is refused; (3) call this tool WITHOUT confirm_token to get a preview card and a confirm_token; show the preview and ask the user to confirm; (4) call again with the SAME fields plus confirm_token to create it. Times are Malaysia time unless an offset is given. Returns the share link to send to players.",
  inputSchema: {
    ...Fields,
    confirm_token: z.string().max(400).optional(),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const userId = ctx.getUserId() as string;
    const sb = supabaseForUser(ctx) as any;

    // Malaysia time default: a bare "2026-10-09T20:30:00" means 20:30 in KL.
    const toIso = (s: string) => (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? new Date(s) : new Date(`${s}+08:00`)).toISOString();
    const start = toIso(input.start_at);
    const end = input.end_at ? toIso(input.end_at) : null;
    if (Date.parse(start) < Date.now() + 10 * 60_000) {
      return errorResult("The start time must be at least 10 minutes from now.", "start_in_past");
    }
    if (end && Date.parse(end) <= Date.parse(start)) {
      return errorResult("The end time must be after the start time.", "bad_end");
    }
    const feeCents = Math.round((input.fee_myr ?? 0) * 100);
    if (feeCents > 0 && !input.payment_qr_url) {
      return errorResult(
        "This is a paid session, so players need your DuitNow QR. Ask the user for a screenshot of their DuitNow / bank QR, call host_upload_payment_qr with it, then retry with payment_qr_url.",
        "payment_qr_required",
      );
    }
    if (input.payment_qr_url && !/\/storage\/v1\/object\/(sign|public)\/manual-payments\//.test(input.payment_qr_url)) {
      return errorResult("Use the payment_qr_url returned by host_upload_payment_qr (verified QRs only).", "payment_qr_unverified");
    }

    let sportId: string | null = null;
    let sportName: string | null = null;
    if (input.sport) {
      const { data: sports } = await sb.from("sports").select("id, slug, name").limit(200);
      const want = input.sport.toLowerCase();
      const hit = (sports ?? []).find(
        (s: any) => String(s.slug).toLowerCase() === want || String(s.name).toLowerCase() === want,
      );
      if (!hit) return errorResult(`Unknown sport "${input.sport}". Ask the user to pick one ILWIR supports.`, "unknown_sport");
      sportId = hit.id;
      sportName = hit.name;
    }

    const payload = {
      title: input.title,
      description: input.description ?? null,
      sport_id: sportId,
      club_id: input.club_id ?? null,
      start_at: start,
      end_at: end,
      venue_name: input.venue_name,
      venue_address: input.venue_address ?? null,
      venue_type: input.venue_type ?? "outdoor",
      lat: input.lat,
      lng: input.lng,
      capacity: input.capacity,
      fee_cents: feeCents,
      currency: "MYR",
      visibility: input.visibility ?? "public",
      access: "open" as const,
      min_skill: input.min_skill ?? null,
      gender: input.gender ?? null,
      payment_qr_url: input.payment_qr_url ?? null,
      payment_qr_verified: Boolean(input.payment_qr_url),
      include_host: true,
      photographer: false,
    };
    const fingerprint = fingerprintPublishState({ actor: userId, action: "host_create_session", payload });
    const subject = `create:${userId}`;

    if (!input.confirm_token) {
      const whenKl = new Date(start).toLocaleString("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      });
      return jsonResult(
        {
          preview: {
            title: payload.title,
            sport: sportName,
            when: `${whenKl} (Malaysia time)`,
            venue: payload.venue_name,
            address: payload.venue_address,
            map: mapsUrl(payload.lat, payload.lng, payload.venue_name),
            capacity: payload.capacity,
            fee: feeCents > 0 ? `RM ${(feeCents / 100).toFixed(2)} per player · DuitNow QR verified` : "Free",
            visibility: payload.visibility,
          },
          confirm_token: issuePublishConfirmToken({ productId: subject, fingerprint }),
          next_step:
            "Show this preview and ask the user to confirm. If they say yes, call host_create_session again with the SAME fields plus this confirm_token (valid 15 minutes). If they change anything, call without a token to get a new preview.",
        },
        "session_preview",
      );
    }

    const v = verifyPublishConfirmToken({ token: input.confirm_token, productId: subject, fingerprint });
    if (!v.ok) {
      const why =
        v.code === "confirm_token_stale"
          ? "The details changed since the preview. Get a fresh preview (call without confirm_token) and confirm again."
          : v.code === "confirm_token_expired"
            ? "The preview expired. Get a fresh preview and confirm again."
            : "That confirm_token is not valid for these details.";
      return errorResult(why, v.code);
    }

    try {
      const { createSessionCore } = await import("@/lib/sessions.functions");
      const row: any = await createSessionCore(sb, userId, payload as never);
      const slug = row?.slug ?? null;
      return jsonResult(
        {
          created: true,
          session_id: row?.id,
          share_link: slug ? `https://ilwirsports.app/join/${slug}` : `https://ilwirsports.app/sessions/${row?.id}`,
          manage_link: `https://ilwirsports.app/sessions/${row?.id}/host`,
          next_step:
            "Congratulate the host, give them the share_link to send to players (WhatsApp/IG), and mention they can edit, lock joins or message players from here any time.",
        },
        "session_created",
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return errorResult(`ILWIR refused this session: ${msg}`, "create_refused");
    }
  },
});
