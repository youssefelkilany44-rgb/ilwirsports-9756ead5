import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import { SPLIT_HALVES_RELEASE_ENABLED, splitHalvesTierLabel } from "@/lib/sessions/split-halves";

export default defineTool({
  name: "join_session_with_confirmation",
  title: "Ask ILWIR: join session (with confirmation)",
  description:
    "PLAYER joins a session (two-step). For Pay as You Play, preview packages and ask the player for halves_selected before confirmation. Use ONLY when the signed-in user asks to join / book a spot — never to look up a roster or host details (hosts: use host_get_roster / host_get_checkin_code). Call with confirm=false to preview (time, venue, price, spots left), then confirm=true to join or be waitlisted. For paid sessions it returns the payment step. Always returns the session link where the player's own rotating check-in QR + backup code appear 30 min before kickoff.",
  inputSchema: {
    session_id: z.string().uuid(),
    halves_selected: z.number().int().min(1).max(4).optional().describe("Pay as You Play package: 1H, 2H, or FULL. Never guess; preview offered prices first."),
    confirm: z.boolean().describe("Must be true to actually join. False returns a preview only."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async ({ session_id, confirm, halves_selected }, ctx) => {
    if (!ctx.isAuthenticated())
      return errorResult("Please sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx);
    const userId = ctx.getUserId() as string;
    const { data: s, error } = await sb
      .from("sessions")
      .select(
        "id, slug, title, start_at, end_at, venue_name, fee_cents, currency, capacity, status, host_id, joins_locked, gender",
      )
      .eq("id", session_id)
      .maybeSingle();
    if (error || !s) return errorResult("Session not available.", "not_found");
    // Spec 017 FR-017-27: everything a player needs after joining, in one place.
    const sessionUrl = `https://ilwirsports.app/sessions/${s.id}`;
    const kl = (iso: string | null) =>
      iso
        ? new Date(iso).toLocaleString("en-GB", {
            timeZone: "Asia/Kuala_Lumpur",
            weekday: "short",
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
            hour12: true,
          })
        : "TBC";
    const qrOpens = s.start_at ? kl(new Date(Date.parse(s.start_at) - 30 * 60_000).toISOString()) : null;
    const paid = (s.fee_cents ?? 0) > 0;
    // When the release gate is OFF, standard MCP joins are byte-for-byte
    // compatible with the current session RPC and do not query new tables.
    let packages: Array<{ halves: number; label: string; amount_cents: number }> | null = null;
    if (SPLIT_HALVES_RELEASE_ENABLED) {
      const { data: row, error: splitError } = await (sb as any)
        .from("session_split_halves").select("halves_count,tiers_cents")
        .eq("session_id", session_id).maybeSingle();
      if (splitError) {
        return errorResult("Could not verify offered packages. Open the session page.", "split_halves_unavailable");
      }
      if (row) {
        const count = Number(row.halves_count);
        const prices = row.tiers_cents as Record<string, unknown> | null;
        if (![2, 3, 4].includes(count) || !prices || typeof prices !== "object") {
          return errorResult("Package configuration requires host review.", "split_halves_invalid");
        }
        packages = Object.entries(prices)
          .map(([key, amount]) => ({ halves: Number(key), amount_cents: Number(amount) }))
          .filter((item) => Number.isInteger(item.halves) && item.halves >= 1 &&
            item.halves <= count && Number.isSafeInteger(item.amount_cents) &&
            item.amount_cents >= 0 && item.amount_cents <= 100_000)
          .sort((a, b) => a.halves - b.halves)
          .map((item) => ({ ...item, label: splitHalvesTierLabel(item.halves, count) }));
        if (!packages.some((item) => item.halves === count)) {
          return errorResult("Full-match package is missing.", "split_halves_invalid");
        }
      }
    }
    if (!packages && halves_selected !== undefined) {
      return errorResult("This session does not offer split halves.", "no_split_halves");
    }
    const selected = packages?.find((item) => item.halves === halves_selected) ?? null;
    if (packages && halves_selected !== undefined && !selected) {
      return errorResult("Choose one of the offered playing packages.", "package_not_offered");
    }
    const dueCents = selected?.amount_cents ?? (s.fee_cents ?? 0);
    if (
      !["scheduled", "live"].includes(String(s.status)) ||
      (s.end_at && new Date(s.end_at).getTime() <= Date.now())
    ) {
      return errorResult("This session is closed or has ended.", "session_closed");
    }

    if (!confirm) {
      // Preview only. The participant list can go stale; the locked join_session
      // RPC is the ONLY authority for capacity, moderation and waitlisting.
      const { data: parts, error: partsError } = await sb
        .from("session_participants")
        .select("user_id, status")
        .eq("session_id", session_id);
      if (partsError)
        return errorResult("Session preview is temporarily unavailable.", "preview_failed");
      const mine = (parts ?? []).find((p) => p.user_id === userId);
      if (mine?.status === "kicked")
        return errorResult("You were removed from this session.", "kicked");
      if (["joined", "attended", "waitlist"].includes(mine?.status ?? "")) {
        return jsonResult({
          ok: true,
          already_joined: true,
          status: mine?.status,
          message:
            mine?.status === "waitlist"
              ? "You're already on the waitlist."
              : "You're already in this session.",
        });
      }
      if (s.joins_locked && s.host_id !== userId)
        return errorResult("Joins are locked for this session.", "joins_locked");

      const occupied = (parts ?? []).filter(
        (p) => p.status === "joined" || p.status === "attended",
      ).length;
      const spotsLeft = Math.max(0, (s.capacity ?? 0) - occupied);
      const feeText = packages && !selected
        ? "Choose a playing package to see your payment amount."
        : dueCents === 0 ? "Free" : "RM " + (dueCents / 100).toFixed(2);
      return jsonResult({
        preview: true,
        ...(packages ? { split_halves_options: packages,
          selected_halves: halves_selected ?? null,
          selected_amount_cents: selected?.amount_cents ?? null } : {}),
        will_happen: [
          `Request a place in "${s.title}" at ${s.venue_name ?? "the venue"}.`,
          `Kick-off ${kl(s.start_at)} (Malaysia time).`,
          `Fee: ${feeText}.`,
          paid
            ? "After joining, pay the host via their DuitNow QR in the app and upload your receipt — your check-in QR unlocks once the host approves."
            : `Your personal check-in QR + backup code appear on the session page from ${qrOpens} (30 min before kickoff).`,
        ],
        warnings:
          spotsLeft === 0
            ? ["No seats currently available — you may be waitlisted."]
            : spotsLeft === 1
              ? ["Only one seat currently available — status can change before confirmation."]
              : [],
        next_action: packages
          ? "Ask the player to select 1H, 2H or FULL from the prices above. Repeat with halves_selected and confirm=true; never guess."
          : "Call this tool again with confirm=true to request a place.",
      });
    }

    if (packages && !selected) {
      return errorResult("Choose a 1H / 2H / FULL package first. Preview again for current prices.", "package_required");
    }
    // A split join commits package choice, fee snapshot and participant row
    // atomically. Standard sessions keep their original join_session RPC.
    const { data: status, error: joinError } = packages
      ? await (sb as any).rpc("join_session_split_halves", {
          p_session_id: session_id,
          p_halves_selected: selected!.halves,
        })
      : await sb.rpc("join_session", {
          _session_id: session_id,
        });
    if (joinError) {
      const message = joinError.message ?? "";
      if (/closed|ended/i.test(message))
        return errorResult("This session is closed or has ended.", "session_closed");
      if (/locked/i.test(message))
        return errorResult("Joins are locked for this session.", "joins_locked");
      if (/kicked|removed/i.test(message))
        return errorResult("You were removed from this session.", "kicked");
      // Retrying never fixes these two — tell the model what will.
      if (message.includes("PHONE_REQUIRED"))
        return errorResult(
          "Add a mobile number before your first session: call update_my_profile_contact with the player's number, then retry the join.",
          "phone_required",
        );
      if (message.includes("CATEGORY_RESTRICTED"))
        return errorResult(
          `This session is for a specific player category (men/women) and this profile has none set or a different one. Ask the player to open ${sessionUrl} and pick their category when prompted, then retry.`,
          "category_restricted",
        );
      return errorResult("Could not join — please try again from the app.", "join_failed");
    }
    if (status === "waitlist")
      return jsonResult({
        ok: true,
        joined: false,
        waitlisted: true,
        status,
        message: `You're on the waitlist for "${s.title}". We'll let you know if a seat opens.`,
      });
    if (status === "joined" || status === "attended")
      return jsonResult({
        ok: true,
        joined: true,
        status,
        message: `You're in "${s.title}" — ${kl(s.start_at)} at ${s.venue_name ?? "the venue"}.`,
        session_link: sessionUrl,
        share_link: s.slug ? `https://ilwirsports.app/join/${s.slug}` : sessionUrl,
        ...(packages ? { playing_package: selected?.label, payable_amount_cents: dueCents } : {}),
        payment_step: paid
          ? `Open ${sessionUrl} → Pay: scan the host's DuitNow QR (RM ${(dueCents / 100).toFixed(2)}), then upload your receipt. Your check-in QR unlocks when the host approves.`
          : null,
        check_in: `On match day open ${sessionUrl}: from ${qrOpens} your rotating QR + 6-character backup code appear — show it to the host at the venue.`,
      });
    return errorResult(
      "Could not confirm your place — please try again from the app.",
      "join_failed",
    );
  },
});
