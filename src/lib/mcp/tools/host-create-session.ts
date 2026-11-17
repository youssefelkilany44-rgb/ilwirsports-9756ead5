import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import {
  fingerprintConfirmState,
  issueConfirmToken,
  redeemConfirmTokens,
} from "./_confirm-token";

const TOOL_NAME = "host_create_session";
import { mapsUrl } from "@/lib/geocode.server";
import {
  genderToDb,
  lineupSummaryLine,
  missingSteps,
  perPlayerCents,
  planLineup,
  type LineupPlan,
} from "@/lib/session-create-guide";
import { toMalaysiaIso } from "@/lib/format-datetime";
import { capacityForLineup } from "@/lib/lineup/capacity";
import { formationsFor } from "@/lib/lineup/formations";
import { classifyToolError } from "../_telemetry";
import { getSessionArticleSummary } from "@/lib/session-article/lookup.server";
import { claimSpot, saveLineupSettings, setWhatsappLink } from "@/lib/lineup/lineup.server";
import { digestUrl } from "@/lib/mcp/session-lineup-mcp";
import { SPLIT_HALVES_RELEASE_ENABLED, splitHalvesAllowedSport, splitHalvesConfigSchema, splitHalvesPriceForChoice, splitHalvesPriceSummary, type SplitHalvesConfig } from "@/lib/sessions/split-halves";
import { canonicalWhatsAppGroupInvite } from "@/lib/whatsapp-group-invite";

/**
 * 023 FR-011: after the session row exists, save its lineup (on/off, teams, formation, names) and the
 * optional WhatsApp group link through the lineup server. Both are non-critical: the session is already
 * created, so a failure is reported in `lineup` and the host can fix it with host_set_lineup.
 */
async function persistCreateLineup(
  sb: SupabaseClient,
  userId: string,
  sessionId: string,
  plan: Extract<LineupPlan, { ok: true }>,
  whatsappUrl: string | null,
) {
  const outcome: {
    status: "saved" | "off" | "not_applicable" | "failed";
    team_count: number | null;
    formation: string | null;
    team_names: string[] | "defaults";
    whatsapp: "saved" | "none" | "failed";
    message: string | null;
  } = {
    status: plan.applicable ? (plan.enabled ? "saved" : "off") : "not_applicable",
    team_count: plan.applicable && plan.enabled ? plan.teamCount : null,
    formation: plan.applicable && plan.enabled ? plan.formation : null,
    team_names: plan.teamNames ?? "defaults",
    whatsapp: whatsappUrl ? "saved" : "none",
    message: null,
  };
  const fixLater = "The session was created. Set its lineup with host_set_lineup.";
  if (plan.applicable && plan.enabled && plan.formation) {
    try {
      const saved = await saveLineupSettings(sb, userId, {
        sessionId,
        teamCount: plan.teamCount,
        formation: plan.formation,
        teams: plan.teamNames?.map((name) => ({ name })),
      });
      if (!saved.ok) {
        outcome.status = "failed";
        outcome.message = fixLater;
      }
    } catch {
      outcome.status = "failed";
      outcome.message = fixLater;
    }
  }
  if (whatsappUrl) {
    try {
      const linked = await setWhatsappLink(sb, { sessionId, url: whatsappUrl });
      if (!linked.ok) {
        outcome.whatsapp = "failed";
        outcome.message = outcome.message ?? fixLater;
      }
    } catch {
      outcome.whatsapp = "failed";
      outcome.message = outcome.message ?? fixLater;
    }
  }
  return outcome;
}

function safeDatabaseError(operation: string, error: unknown) {
  const postgresCode = String((error as { code?: unknown } | null)?.code ?? "");
  const mapped = classifyToolError({ code: postgresCode, message: `Could not ${operation}.` });
  const hint = mapped.hint ?? "Retry once; if it repeats, ask a session admin to check this operation.";
  return errorResult(`host_create_session: ${mapped.message} — ${hint}`, mapped.code);
}

/**
 * Spec 017 FR-017-20/25 — guided session creation from chat.
 *
 * Mirrors the app's 5-step wizard (Basics → Format → Sport → Community →
 * Review). The tool NEVER invents an answer: every field the host has not
 * chosen comes back as a question with the app's own choices
 * (`status: "needs_input"`). Only when everything is answered does it return
 * a summary + confirm_token; a second call with the same answers + token
 * creates the session through the SAME core as the app (createSessionCore →
 * create_session_with_host_participant), which seats the host on the roster
 * when they play, enforces the DuitNow QR for paid sessions and returns the
 * share link.
 */
const isoDate = z
  .string()
  .max(40)
  .refine(
    (s) => !Number.isNaN(Date.parse(toMalaysiaIso(s))),
    "Use ISO date-time, e.g. 2026-10-09T21:00",
  );

/** Format an instant in Malaysia time, e.g. "Fri, 9 Oct, 9:30 pm". */
function fmtMyt(iso: string, withDay = false): string {
  return new Date(iso).toLocaleString("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    ...(withDay ? { weekday: "short" as const, day: "numeric" as const, month: "short" as const } : {}),
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

const Answers = {
  title: z.string().trim().min(3).max(120).optional(),
  sport: z.string().trim().max(60).optional().describe("Sport name, e.g. 'Futsal'."),
  start_at: isoDate.optional().describe("Malaysia time unless an offset is given."),
  end_at: isoDate.optional(),
  venue_name: z.string().trim().max(200).optional(),
  venue_address: z.string().trim().max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  venue_confirmed: z.boolean().optional().describe("true ONLY after the host said 'yes, that's the location'."),
  venue_type: z.enum(["indoor", "outdoor"]).optional(),
  capacity: z.number().int().min(2).max(200).optional().describe("Total players including the host if the host plays."),
  host_plays: z.boolean().optional().describe("Is the host playing (takes a roster spot)?"),
  fee_mode: z.enum(["free", "fixed", "split"]).optional(),
  fee_myr: z.number().min(0).max(10000).optional().describe("fixed: per player. split: TOTAL court cost."),
  split_halves_enabled: z.boolean().optional().describe("Optional Football/Futsal Pay-as-you-play mode. The feature is still release-gated; if true, creation refuses rather than falling back to a flat fee."),
  split_halves_count: z.union([z.literal(2), z.literal(3), z.literal(4)]).optional().describe("Host-selected number of segments; release-gated."),
  split_halves_minutes_note: z.number().int().min(1).max(120).nullable().optional().describe("Optional informational minutes per half; not match timing."),
  split_halves_tiers: z.array(z.object({ halves: z.number().int().min(1).max(4), price_myr: z.number().min(0).max(1000) }).strict()).min(1).max(4).optional().describe("Explicit per-package MYR prices, e.g. [{halves:1,price_myr:7},{halves:2,price_myr:13},{halves:3,price_myr:18}]. Must include full match."),
  payment_qr_url: z.string().url().max(2048).optional().describe("From host_upload_payment_qr."),
  play_format: z.string().max(20).optional(),
  game_template: z.enum(["casual", "king_stay", "league", "mini_playoff"]).optional(),
  gender: z.enum(["mixed", "men", "women"]).optional(),
  min_skill: z.enum(["any", "beginner", "intermediate", "advanced", "pro"]).optional(),
  visibility: z.enum(["public", "unlisted", "club", "private"]).optional(),
  access: z
    .enum(["open", "private"])
    .default("open")
    .describe("Join approval: open lets players join directly; private requires host approval."),
  description: z.string().trim().max(2000).optional(),
  club_id: z.string().uuid().optional(),
  // Use the exact recurrence values offered in the web wizard. Never silently
  // treat an absent choice as weekly: a single event is the safe default.
  recurrence_rule: z.enum(["FREQ=DAILY", "FREQ=WEEKLY", "FREQ=WEEKLY;INTERVAL=2", "FREQ=MONTHLY"]).nullable().optional()
    .describe("Optional repeat interval: daily, weekly, biweekly, monthly or one-off (null). A bounded future series requires available host slots."),
  // 023 FR-011 "Teams & lineup" (football and futsal only). Every field is optional: the defaults apply.
  lineup: z.boolean().optional().describe("Football/futsal only. Lineup on or off. Default on."),
  lineup_team_count: z
    .number()
    .int()
    .min(2)
    .max(4)
    .optional()
    .describe("2, 3 or 4 teams. Default 2."),
  lineup_formation: z
    .string()
    .trim()
    .max(20)
    .optional()
    .describe("A formation from host_session_options. Default: the first for the format."),
  lineup_team_names: z
    .array(z.string().trim().min(1).max(24))
    .max(4)
    .optional()
    .describe("Optional team names. Blank or missing names use the defaults."),
  host_team_index: z.number().int().min(0).max(3).optional()
    .describe("If host_plays and lineup is on: the host's team, zero-based (0 = first team). Ask, never assume."),
  host_slot_key: z.string().regex(/^[A-Z][A-Z0-9]{0,7}$/).optional()
    .describe("If host_plays and lineup is on: the host's chosen formation slot (GK, CB2, ST or SUB). Ask, never assume."),
  whatsapp_group_url: z
    .string()
    .trim()
    .max(300)
    .optional()
    .describe("Optional WhatsApp group invite (https://chat.whatsapp.com/...)."),
};

export default defineTool({
  name: "host_create_session",
  title: "Host: create a session (guided, step by step)",
  description:
    "Create an ILWIR session the same way the app's 5-step wizard does. ALWAYS use this (never admin_insert) to create sessions. Call it with whatever the host has ALREADY said — never guess or default anything. While answers are missing it returns status 'needs_input' with the next questions and their allowed choices: ask the host those questions (offer the choices), then call again with ALL answers so far. Location: use host_search_venue (plus your own web search if helpful), show the options with map links and ask 'Is this the location?' — set venue_confirmed=true only after a yes. Paid sessions: get the host's DuitNow QR via host_upload_payment_qr first. When everything is answered it returns a summary + confirm_token: show the summary, and only if the host confirms call again with the SAME answers + confirm_token. Football and futsal sessions get a lineup by default (on, 2 teams, the first formation for the format); offer the lineup choices from host_session_options but never force them. The optional WhatsApp group link is saved with the session. Returns the share link and host check-in link.",
  inputSchema: { ...Answers, confirm_token: z.string().max(400).optional() },
  annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
  handler: async (input, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    // A102: never silently create a flat-fee match if the host requested
    // Pay-as-you-play. The guarded mode needs atomic per-player fees first.
    if (!SPLIT_HALVES_RELEASE_ENABLED && (input.split_halves_enabled === true || input.split_halves_count !== undefined || input.split_halves_tiers !== undefined || input.split_halves_minutes_note !== undefined)) {
      return errorResult(
        "Split-Halves is still being verified. A football/futsal session with package pricing cannot be created yet; please use standard pricing or return when the feature is released.",
        "SPLIT_HALVES_NOT_RELEASED",
      );
    }
    const access = input.access ?? "open";
    if (access !== "open" && access !== "private") {
      return errorResult("Choose open or private join approval for this session.", "invalid_access");
    }
    const userId = ctx.getUserId() as string;
    const sb = supabaseForUser(ctx) as any;

    // Resolve sport first: the step-3 questions depend on it.
    let sportId: string | null = null;
    let sportName: string | null = null;
    if (input.sport) {
      const { data: sports, error: sportReadError } = await sb.from("sports").select("id, slug, name").order("name");
      if (sportReadError) return safeDatabaseError("read the sport list", sportReadError);
      const want = input.sport.toLowerCase().trim();
      const hit = (sports ?? []).find(
        (s: any) => String(s.slug).toLowerCase() === want || String(s.name).toLowerCase() === want,
      );
      if (!hit) {
        return jsonResult(
          {
            status: "needs_input",
            questions: [
              {
                step: "Basics",
                field: "sport",
                ask: `"${input.sport}" isn't an ILWIR sport. Which one?`,
                choices: (sports ?? []).map((s: any) => ({ value: s.name, label: s.name })),
              },
            ],
          },
          "session_questions",
        );
      }
      sportId = hit.id;
      sportName = hit.name;
    }

    if (SPLIT_HALVES_RELEASE_ENABLED && input.split_halves_enabled !== true &&
        (input.split_halves_count !== undefined || input.split_halves_tiers !== undefined ||
          input.split_halves_minutes_note !== undefined)) {
      return errorResult("Enable Split-Halves before providing half packages, or remove package fields.", "SPLIT_HALVES_NOT_ENABLED");
    }
    if (input.split_halves_enabled === true && !splitHalvesAllowedSport(sportName) && sportName) {
      return errorResult("Pay as You Play is available for Football and Futsal only.", "SPLIT_HALVES_SPORT_NOT_SUPPORTED");
    }
    const missing = missingSteps(input, sportName)
      .filter((q) => !input.split_halves_enabled ||
        !["fee_mode", "fee_myr", "payment_qr_url"].includes(q.field));
    if (input.split_halves_enabled) {
      if (input.split_halves_count === undefined) {
        missing.push({
          step: "Format", field: "split_halves_count",
          ask: "How many playing halves: 2, 3 or 4? The default for new sessions is OFF.",
          choices: [2,3,4].map(n => ({value:n,label:String(n)+" halves"})),
        });
      }
      if (!input.split_halves_tiers?.length) {
        missing.push({
          step: "Payment",field: "split_halves_tiers",
          ask: "How much for 1 half, 2 halves and full match? Include full-match price. Give MYR for each package.",
        });
      }
      if (input.split_halves_tiers?.some(t => t.price_myr > 0) && !input.payment_qr_url) {
        missing.push({
          step: "Payment",field: "payment_qr_url",
          ask: "Upload one reusable static DuitNow QR (not a fixed-amount QR). The same QR is shown for every price.",
        });
      }
    }
    if (missing.length) {
      return jsonResult(
        {
          status: "needs_input",
          answered: Object.fromEntries(
            Object.entries(input).filter(([k, v]) => v !== undefined && k !== "confirm_token"),
          ),
          questions: missing,
          next_step:
            "Ask the host these questions in a friendly, short way (a few at a time, in wizard order), offering the listed choices. Do NOT pick answers yourself. Then call host_create_session again with ALL answers so far.",
        },
        "session_questions",
      );
    }

    // Bare local times are Malaysia time (D-138); explicit offsets are kept.
    const start = toMalaysiaIso(input.start_at!);
    const end = toMalaysiaIso(input.end_at!);
    if (Date.parse(start) < Date.now() + 10 * 60_000) {
      return errorResult("The start time must be at least 10 minutes from now. Ask the host for a later time.", "start_in_past");
    }
    if (Date.parse(end) <= Date.parse(start)) {
      return errorResult("The end time must be after the start time.", "bad_end");
    }
    // 023 FR-011: the lineup is checked before anything is created, so a bad formation or team count never
    // leaves a half-made session behind.
    const plan = planLineup({
      sport: sportName,
      playFormat: input.play_format,
      enabled: input.lineup,
      teamCount: input.lineup_team_count,
      formation: input.lineup_formation,
      teamNames: input.lineup_team_names,
    });
    if (!plan.ok) return errorResult(plan.message, plan.code);

    // Spec 034: Including the host in the roster is NOT a pitch assignment.
    // The MCP wizard must ask the same team + position question as the app
    // wizard, before issuing a create-confirm token. Never silently choose GK.
    const hostNeedsSpot = input.host_plays === true && plan.applicable && plan.enabled;
    const chosenFormation = hostNeedsSpot
      ? formationsFor(sportName, input.play_format).find((f) => f.name === plan.formation)
      : null;
    if (hostNeedsSpot && chosenFormation) {
      const choices = [...chosenFormation.slots.map((s) => ({ value: s.key, label: `${s.label} (${s.key})` })), { value: "SUB", label: "Substitute / bench (SUB)" }];
      const questions = [];
      if (input.host_team_index === undefined) questions.push({
        step: "Format", field: "host_team_index", ask: "You are playing. Which team will you play for?",
        choices: Array.from({ length: plan.teamCount }, (_, i) => ({ value: i, label: plan.teamNames?.[i] ?? `Team ${i + 1}` })),
      });
      if (!input.host_slot_key) questions.push({
        step: "Format", field: "host_slot_key", ask: "Which position will you play on the pitch (or SUB for bench)?", choices,
      });
      if (questions.length) return jsonResult({
        status: "needs_input",
        answered: Object.fromEntries(Object.entries(input).filter(([key, val]) => val !== undefined && key !== "confirm_token")),
        questions,
        next_step: "Ask the host to select their actual team and playing position. Keep the existing answers and call host_create_session again. Do not create until both are confirmed.",
      }, "session_questions");
      if (input.host_team_index! >= plan.teamCount) return errorResult("That host team is not on this lineup.", "HOST_TEAM_OUT_OF_RANGE");
      if (!choices.some((c) => c.value === input.host_slot_key)) return errorResult("That host position does not exist in the chosen formation.", "HOST_SLOT_UNKNOWN");
    }

    // An enabled lineup owns the booking capacity: the preview, the split fee,
    // the confirmation fingerprint and the created row all use this one number.
    // The host's requested number rides along so changing it always invalidates
    // the confirm token, even when the lineup derives the same final capacity.
    const requestedCapacity = input.capacity!;
    const lineup = { ...plan, requestedCapacity };
    const lineupFormation =
      lineup.applicable && lineup.enabled
        ? (formationsFor(sportName, input.play_format).find((f) => f.name === lineup.formation) ??
          null)
        : null;
    const lineupCapacity = lineupFormation
      ? capacityForLineup(lineupFormation, lineup.teamCount, requestedCapacity)
      : null;
    const capacity = lineupCapacity?.capacity ?? requestedCapacity;

    let splitConfig: SplitHalvesConfig | null = null;
    if (input.split_halves_enabled === true) {
      if (input.fee_mode !== undefined || input.fee_myr !== undefined) {
        return errorResult("Use split_halves_tiers for Pay as You Play prices. Remove legacy fee_mode/fee_myr to avoid contradictory prices.", "SPLIT_HALVES_PRICE_AMBIGUOUS");
      }
      const requestedTiers = input.split_halves_tiers ?? [];
      if (requestedTiers.some(t => Math.abs(t.price_myr * 100 - Math.round(t.price_myr * 100)) > 0.000001)) {
        return errorResult("Use prices in exact MYR cents (e.g. 7.50).", "SPLIT_HALVES_INVALID_CENTS");
      }
      const parsed = splitHalvesConfigSchema.safeParse({
        enabled: true,currency: "MYR",
        halves_count: input.split_halves_count,
        segment_minutes_note: input.split_halves_minutes_note ?? null,
        tiers: requestedTiers.map(t => ({
          halves:t.halves,price_cents:Math.round(t.price_myr * 100),
        })),
      });
      if (!parsed.success) {
        return errorResult("Provide unique, valid 1H / 2H / full package prices. Full match is required.", "SPLIT_HALVES_INVALID_CONFIG");
      }
      splitConfig=parsed.data;
      const feeClasses = new Set(splitConfig.tiers.map(t => t.price_cents === 0 ? "free" : "paid"));
      if (feeClasses.size !== 1) {
        return errorResult("All packages must be paid, or all free; mixed free/paid packages are not supported.", "SPLIT_HALVES_MIXED_PAYMENT_UNSUPPORTED");
      }
      if (!plan.applicable || !plan.enabled) {
        return errorResult("Pay as You Play needs a team lineup so players can choose a spot.", "SPLIT_HALVES_LINEUP_REQUIRED");
      }
    }
    const feeCents = splitConfig
      ? splitHalvesPriceForChoice(splitConfig,splitConfig.halves_count)
      : perPlayerCents(input.fee_mode, input.fee_myr, capacity);
    if (splitConfig && feeCents > 0 && !/\/storage\/v1\/object\/sign\/manual-payments\//.test(input.payment_qr_url ?? "")) {
      return errorResult("Upload one private, reusable static DuitNow QR through host_upload_payment_qr.", "SPLIT_HALVES_STATIC_QR_REQUIRED");
    }
    if (feeCents > 0 && !/\/storage\/v1\/object\/(sign|public)\/manual-payments\//.test(input.payment_qr_url ?? "")) {
      return errorResult("Use the payment_qr_url returned by host_upload_payment_qr (verified DuitNow QR).", "payment_qr_unverified");
    }
    const rawWhatsappUrl = input.whatsapp_group_url?.trim() ?? "";
    const whatsappUrl = canonicalWhatsAppGroupInvite(rawWhatsappUrl);
    if (rawWhatsappUrl && !whatsappUrl) {
      return errorResult("Enter a valid WhatsApp group invite link.", "INVALID_LINK");
    }

    const payload = {
      title: input.title!,
      description: input.description ?? null,
      sport_id: sportId,
      club_id: input.club_id ?? null,
      start_at: start,
      end_at: end,
      venue_name: input.venue_name!,
      venue_address: input.venue_address ?? null,
      venue_type: input.venue_type!,
      lat: input.lat!,
      lng: input.lng!,
      capacity,
      fee_cents: feeCents,
      ...(splitConfig ? {split_halves:splitConfig} : {}),
      currency: "MYR",
      visibility: input.visibility!,
      access,
      min_skill: input.min_skill === "any" ? null : (input.min_skill as any),
      gender: genderToDb(input.gender),
      play_format: input.play_format ?? null,
      game_template: input.game_template!,
      payment_qr_url: feeCents > 0 ? input.payment_qr_url! : null,
      payment_qr_verified: feeCents > 0,
      include_host: input.host_plays!,
      photographer: false,
      recurrence_rule: input.recurrence_rule ?? null,
    };
    const fingerprint = fingerprintConfirmState({
      actor: userId,
      action: "host_create_session",
      payload,
      lineup,
      hostSeat: hostNeedsSpot ? { team_index: input.host_team_index, slot: input.host_slot_key } : null,
      whatsapp: digestUrl(whatsappUrl),
    });
    const subject = `create:${userId}`;

    if (!input.confirm_token) {
      const spots = payload.capacity - (payload.include_host ? 1 : 0);
      const who: Record<string, string> = { male: "Men only", female: "Women only", any: "Mixed" };
      return jsonResult(
        {
          status: "ready_to_confirm",
          summary: {
            title: payload.title,
            sport: [sportName, payload.play_format].filter(Boolean).join(" · "),
            when: `${fmtMyt(start, true)} – ${fmtMyt(end, false)} (Malaysia time)`,
            venue: `${payload.venue_name}${payload.venue_address ? ` — ${payload.venue_address}` : ""} (${payload.venue_type})`,
            map: mapsUrl(payload.lat, payload.lng, payload.venue_name),
            players: `${payload.capacity} total${payload.include_host ? " including you" : ""} · ${spots} open spots`,
            ...(capacity !== requestedCapacity
              ? {
                  capacity_adjustment: `The selected lineup requires ${capacity} total places (you requested ${requestedCapacity}).`,
                }
              : {}),
            ...(splitConfig ? { split_halves_packages: splitHalvesPriceSummary(splitConfig), segment_minutes_note:splitConfig.segment_minutes_note } : {}),
            price: splitConfig ? splitHalvesPriceSummary(splitConfig) :
              feeCents > 0
                ? `RM ${(feeCents / 100).toFixed(2)} per player${input.fee_mode === "split" ? ` (RM ${input.fee_myr} split ${payload.capacity} ways)` : ""} · paid to your verified DuitNow QR`
                : "Free",
            who_can_join: who[payload.gender],
            level: input.min_skill === "any" ? "All levels" : input.min_skill,
            style: payload.game_template,
            recurrence: payload.recurrence_rule ?? "One-off",
            recurrence_note: payload.recurrence_rule
              ? "This creates up to 8 occurrences, subject to host-plan capacity. Only the saved occurrences are bookable; the result will confirm whether the series was created."
              : undefined,
            visibility: payload.visibility,
            access: payload.access,
            lineup: lineupSummaryLine(lineup),
            host_position: hostNeedsSpot ? `${lineup.teamNames?.[input.host_team_index!] ?? `Team ${input.host_team_index! + 1}`} · ${input.host_slot_key}` : (input.host_plays ? "Lineup not applicable" : "Host not playing"),
            whatsapp_group: whatsappUrl ? "Link will be saved" : "None yet",
          },
          confirm_token: issueConfirmToken({ actorId: userId, tool: TOOL_NAME, target: subject, fingerprint }),
          next_step:
            "Show this summary neatly and ask 'Shall I create it?'. If yes, call host_create_session again with the SAME answers plus confirm_token (valid 15 min). If anything changes, call without a token to get a new summary.",
        },
        "session_preview",
      );
    }

    // Verify and spend the token (single use) before the session is created.
    // Spent through the caller's own client: RLS lets a user record only their own nonce
    // (migration 20261022099200), so this host tool never needs the service role.
    const v = await redeemConfirmTokens(supabaseForUser(ctx) as any, {
      actorId: userId,
      tool: TOOL_NAME,
      entries: [{ token: input.confirm_token, target: subject, fingerprint }],
    });
    if (!v.ok) {
      const why =
        v.code === "confirm_token_stale"
          ? "Something changed since the summary. Get a fresh summary (call without confirm_token) and confirm again."
          : v.code === "confirm_token_expired"
            ? "The summary expired. Get a fresh one and confirm again."
            : "That confirm_token is not valid for these answers.";
      return errorResult(why, v.code);
    }

    let row: any;
    try {
      const { createSessionCore } = await import("@/lib/sessions.functions");
      row = await createSessionCore(sb, userId, payload as never);
    } catch (e) {
      return safeDatabaseError("create the session", e);
    }

    // createSessionCore returns the row committed by
    // create_session_with_host_participant. A paid session must only be
    // reported as ready to share when that database read-back confirms the
    // exact verified QR the host supplied; echoing the request alone would
    // turn a failed persistence into a buyer-facing payment dead end.
    if (
      feeCents > 0 &&
      (row?.payment_qr_url !== payload.payment_qr_url || row?.payment_qr_verified !== true)
    ) {
      return errorResult(
        `Session ${row?.id ?? "(unknown id)"} was created, but its saved payment QR could not be verified. Do not share it until an admin checks its payment setup.`,
        "payment_qr_readback_failed",
      );
    }

    if (splitConfig) {
      const {data: persisted, error: splitReadError} = await sb
        .from("session_split_halves")
        .select("halves_count,tiers_cents")
        .eq("session_id",row.id).maybeSingle();
      const expectedTiers=Object.fromEntries(
        splitConfig.tiers.map(t => [String(t.halves),t.price_cents]));
      if (splitReadError || persisted?.halves_count !== splitConfig.halves_count ||
          JSON.stringify(persisted?.tiers_cents ?? null) !== JSON.stringify(expectedTiers)) {
        return errorResult(
          "The session was created but package prices could not be verified in the database. Do not share or recreate it; contact an admin with session ID " + row.id + ".",
          "split_halves_readback_failed",
        );
      }
    }

    // Prove the roster: the host must be seated when they play.
    const { data: parts, error: rosterError } = await sb
      .from("session_participants")
      .select("user_id, status")
      .eq("session_id", row.id);
    if (rosterError) {
      return errorResult(
        `host_create_session: Session ${row.id} was created, but its roster could not be verified. — Ask a session admin to check its roster before sharing the link.`,
        "roster_readback_failed",
      );
    }
    const hostSeated = (parts ?? []).some((p: any) => p.user_id === userId && ["joined", "attended"].includes(p.status));
    const lineupOutcome = await persistCreateLineup(sb, userId, row.id, lineup, whatsappUrl);
    let hostPosition: { status: "saved" | "failed" | "not_applicable"; team_index?: number; slot?: string; reason?: string } = { status: "not_applicable" };
    if (hostNeedsSpot) {
      if (!hostSeated) {
        hostPosition = { status: "failed", reason: "Host is not on the joined roster; repair the roster before picking a position." };
      } else if (lineupOutcome.status !== "saved") {
        hostPosition = { status: "failed", reason: "Lineup could not be saved; set up the lineup before picking a host position." };
      } else {
        try {
          const claimed = await claimSpot(sb, { sessionId: row.id, teamIndex: input.host_team_index!, slot: input.host_slot_key! });
          hostPosition = claimed.ok
            ? { status: "saved", team_index: claimed.teamIndex, slot: claimed.slot }
            : { status: "failed", reason: claimed.message };
        } catch {
          hostPosition = { status: "failed", reason: "Position could not be confirmed. Open the session lineup and choose an open position." };
        }
      }
    }
    const slug = row?.slug ?? null;
    // The parent may have committed although child-series creation failed.
    // Do not tell the host that a weekly or monthly booking series exists
    // unless the database-confirmed series status says it was created.
    const seriesRequested = !!payload.recurrence_rule;
    const seriesReady = !seriesRequested || row?.series_status === "deferred" || (row?.series_status === "created" && Number(row?.series_created) > 0);
    // Spec 023 FR-024: the session story article is written by createSessionCore; null until it exists.
    const article = await getSessionArticleSummary(sb, row.id);
    return jsonResult(
      {
        status: hostPosition.status === "failed"
          ? "created_needs_host_position"
          : seriesReady ? "created" : "created_series_needs_review",
        series: {
          requested: seriesRequested,
          rule: payload.recurrence_rule,
          status: row?.series_status ?? (seriesRequested ? "unknown" : "not_requested"),
          created_children: Number(row?.series_created ?? 0),
          note: seriesReady
            ? (row?.series_status === "deferred"
              ? "Free-host recurrence saved. No extra upcoming slot is reserved now; the next occurrence is generated after this one ends, if host capacity permits."
              : seriesRequested ? "The initial recurring series is saved; future occurrences are separate session records." : "One-off session.")
            : "The original session EXISTS, but additional recurrence is not confirmed. Do not recreate it or promise weekly availability. Open Manage Session or contact support to resolve the host-plan limit and series generation.",
        },
        session_id: row.id,
        article_url: article.article_url,
        start_at: row.start_at ?? start,
        end_at: row.end_at ?? end,
        start_at_myt: fmtMyt(row.start_at ?? start, true),
        end_at_myt: fmtMyt(row.end_at ?? end, false),
        timezone: "Asia/Kuala_Lumpur",
        host_on_roster: hostSeated,
        host_position: hostPosition,
        lineup: lineupOutcome,
        roster: `${(parts ?? []).length} / ${payload.capacity}`,
        share_link: slug ? `https://ilwirsports.app/join/${slug}` : `https://ilwirsports.app/sessions/${row.id}`,
        session_link: `https://ilwirsports.app/sessions/${row.id}`,
        host_checkin_link: `https://ilwirsports.app/sessions/${row.id}/scan`,
        next_step: hostPosition.status === "failed"
          ? "The session exists; DO NOT retry creation or claim it is ready. Tell the host the specific host_position.reason and help select an open spot via pick_my_lineup_spot. Do not circulate the link until lineup placement is repaired."
          : !seriesReady
            ? "Only the original session is confirmed. NEVER recreate it, or describe it as a working recurring series. Explain the hosting-limit/recurrence blocker; use a guarded host-management repair."
            : "Confirm the host team + position were saved. Share the WhatsApp join link and explain individual check-in QR and host scan. Offer edits, payments and roster management.",
      },
      "session_created",
    );
  },
});
