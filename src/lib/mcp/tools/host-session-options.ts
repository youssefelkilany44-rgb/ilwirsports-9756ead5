import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { errorResult, jsonResult, supabaseForUser } from "./_admin";
import { PLAY_FORMATS_BY_SPORT } from "@/lib/play-format";
import {
  FEE_CHOICES,
  GENDER_CHOICES,
  HOST_PLAYS_CHOICES,
  lineupChoices,
  SKILL_CHOICES,
  TEMPLATE_CHOICES,
  VENUE_TYPE_CHOICES,
  VISIBILITY_CHOICES,
} from "@/lib/session-create-guide";

/**
 * Spec 017 FR-017-25 — the menu of choices for each step of the session
 * wizard, read live (sports from the DB), so the assistant can offer real
 * options instead of inventing them.
 */
export default defineTool({
  name: "host_session_options",
  title: "Host: what can I choose when creating a session?",
  description:
    "Returns the choices for every step of creating a session: all ILWIR sports (and the formats for each, e.g. Futsal 4v4/5v5/6v6), free/fixed/split pricing, men/women/mixed, skill levels, indoor/outdoor, match style and visibility, and for football and futsal the lineup choices (on/off, 2-4 teams, formations per format). Use it to present options to the host — never choose for them.",
  inputSchema: { sport: z.string().max(60).optional() },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ sport }, ctx) => {
    if (!ctx.isAuthenticated()) return errorResult("Sign in to ILWIR first.", "unauthenticated");
    const sb = supabaseForUser(ctx) as any;
    const { data: sports } = await sb.from("sports").select("name, slug").order("name");
    const list = (sports ?? []).map((s: any) => ({
      name: s.name,
      formats: PLAY_FORMATS_BY_SPORT[s.name] ?? null,
    }));
    return jsonResult(
      {
        steps: ["1 Basics: title, sport, date/time, location", "2 Format: players, are you playing, free or paid", "3 Sport: format, match style", "4 Community: who can join, level, visibility", "5 Review & confirm"],
        sports: sport ? list.filter((s: any) => s.name.toLowerCase() === sport.toLowerCase()) : list,
        price: FEE_CHOICES,
        host_plays: HOST_PLAYS_CHOICES,
        who_can_join: GENDER_CHOICES,
        level: SKILL_CHOICES,
        venue_type: VENUE_TYPE_CHOICES,
        match_style: TEMPLATE_CHOICES,
        visibility: VISIBILITY_CHOICES,
        recurrence: [
          { value: null, label: "One-off (no repeat)" },
          { value: "FREQ=DAILY", label: "Daily" },
          { value: "FREQ=WEEKLY", label: "Weekly" },
          { value: "FREQ=WEEKLY;INTERVAL=2", label: "Every two weeks" },
          { value: "FREQ=MONTHLY", label: "Monthly" },
        ],
        recurrence_note: "Repeating sessions are created as separate occurrences, subject to host-plan limits. A session is not recurring until series creation is confirmed.",
        lineup: lineupChoices(),
      },
      "session_options",
    );
  },
});
