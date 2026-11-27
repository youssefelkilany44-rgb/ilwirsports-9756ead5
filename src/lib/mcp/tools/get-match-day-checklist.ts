import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import {
  sessionReaderIdentity,
  sessionReadInputSchema,
  sessionReadInputShape,
} from "../session-guidance-identity.server";
import {
  matchDaySchema,
  readMatchDay,
  sessionGuidanceFailure,
} from "../session-guidance-read.server";

export default defineTool({
  name: "get_match_day_checklist",
  title: "Ask ILWIR: match-day checklist",
  description:
    "Read-only session checklist with venue, fee, caller-owned QR status, prayer context, kit and next action. Does not authorize check-in or reward credit.",
  inputSchema: sessionReadInputShape,
  outputSchema: matchDaySchema.shape,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const actor = sessionReaderIdentity(ctx);
    if (!actor) return errorResult("Please sign in first.", "unauthenticated");
    const request = sessionReadInputSchema.safeParse(input);
    if (!request.success) return errorResult("Provide a valid session ID.", "invalid_input");
    try {
      return jsonResult(await readMatchDay(supabaseForUser(ctx), request.data.session_id, actor));
    } catch (error) {
      return sessionGuidanceFailure(error);
    }
  },
});
