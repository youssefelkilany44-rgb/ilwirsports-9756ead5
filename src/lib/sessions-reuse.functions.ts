import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeReusableLineup } from "@/lib/sessions-reuse-lineup";

/**
 * Read-only copy of the current host's own session setup.
 * The wizard creates a NEW session; IDs, rosters, participants, payments,
 * attendance, check-ins and recurrence instances are never copied.
 * An existing verified host QR can be re-signed for the new session;
 * the underlying payment account stays the host's, while payments remain new.
 */
export const getHostedSessionReuseTemplate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ session_id: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context as any;
    const { data: row, error } = await supabase
      .from("sessions")
      .select(
        "id,host_id,title,description,sport_id,venue_id,venue_name,venue_address,city,venue_type,lat,lng,capacity,fee_cents,currency,visibility,min_skill,access,gender,game_template,min_games_per_team,include_host,play_format,photographer,sport_settings,sports(name,slug)",
      )
      .eq("id", data.session_id)
      .eq("host_id", userId)
      .maybeSingle();
    if (error) throw new Error("Could not load this session template. Try again.");
    if (!row) throw new Error("Only the original host can reuse this session.");
    // Read team labels/formation only AFTER authorising the original host.
    // No player slots, user identities, team captains or WhatsApp group links.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: originalLineup, error: lineupError } = await supabaseAdmin
      .from("session_lineup_settings")
      .select("enabled,team_count,formation,teams")
      .eq("session_id", data.session_id)
      .maybeSingle();
    if (lineupError) throw new Error("Could not load previous team settings.");
    const reusableLineup = sanitizeReusableLineup(originalLineup);
    // The QR has a deliberate column-level SELECT restriction. After the
    // authenticated, owner-scoped read above, fetch just this column on the
    // server. Never broaden RLS or return other private session fields.
    let paymentQrUrl: string | null = null;
    let paymentQrVerified = false;
    if (Number(row.fee_cents ?? 0) > 0) {
      const { data: payment, error: paymentError } = await supabaseAdmin
        .from("sessions")
        .select("payment_qr_url, payment_qr_verified")
        .eq("id", data.session_id)
        .eq("host_id", userId)
        .maybeSingle();
      if (paymentError) throw new Error("Could not verify the previous payment setup.");
      const previous = payment?.payment_qr_url;
      // URLs were originally signed for five years. Re-sign the object rather
      // than blindly copying an expired bearer URL from the prior session.
      // Do not trust arbitrary external domains or bucket/path traversal.
      if (previous && payment?.payment_qr_verified === true) {
        try {
          const uri = new URL(previous);
          const expected = new URL(process.env.SUPABASE_URL ?? "");
          const prefix = "/storage/v1/object/sign/manual-payments/";
          if (uri.origin === expected.origin && uri.pathname.startsWith(prefix)) {
            const key = decodeURIComponent(uri.pathname.slice(prefix.length));
            const pathParts = key.split("/");
            if (key && pathParts.every((part) => part && part !== "." && part !== "..")) {
              const { data: signed, error: signError } = await supabaseAdmin.storage
                .from("manual-payments")
                .createSignedUrl(key, 60 * 60 * 24 * 365 * 5);
              if (!signError && signed?.signedUrl) {
                paymentQrUrl = signed.signedUrl;
                paymentQrVerified = true;
              }
            }
          }
        } catch {
          // A missing, revoked, or noncanonical QR requires a new upload;
          // do not block the host from reusing the remaining settings.
        }
      }
    }
    // Allow-list, not a spread of the database row. No participants or receipts.
    return {
      payment_qr_url: paymentQrUrl,
      payment_qr_verified: paymentQrVerified,
      lineup: reusableLineup,
      title: row.title,
      description: row.description,
      sport_id: row.sport_id,
      sport_name: (row.sports as any)?.name ?? null,
      venue_id: row.venue_id,
      venue_name: row.venue_name,
      venue_address: row.venue_address,
      venue_city: row.city,
      venue_type: row.venue_type,
      lat: row.lat,
      lng: row.lng,
      capacity: row.capacity,
      fee_cents: row.fee_cents,
      currency: row.currency,
      visibility: row.visibility,
      min_skill: row.min_skill,
      access: row.access,
      gender: row.gender,
      game_template: row.game_template,
      min_games_per_team: row.min_games_per_team,
      include_host: row.include_host,
      play_format: row.play_format,
      photographer: row.photographer,
      sport_settings: row.sport_settings,
    };
  });
