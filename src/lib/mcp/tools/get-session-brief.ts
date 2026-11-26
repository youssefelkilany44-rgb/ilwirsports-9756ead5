import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import {
  sessionReaderIdentity,
  sessionReadInputSchema,
  sessionReadInputShape,
} from "../session-guidance-identity.server";
import {
  sessionBriefSchema,
  readSessionBrief,
  sessionGuidanceFailure,
} from "../session-guidance-read.server";

export default defineTool({
  name: "get_session_brief",
  title: "Ask ILWIR: session brief",
  description:
    "Read-only caller-visible session brief, occupied-seat count, fee, caller attendance and prayer guidance. Availability is a read, not a confirmed reservation.",
  inputSchema: sessionReadInputShape,
  outputSchema: sessionBriefSchema.shape,
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const actor = sessionReaderIdentity(ctx);
    if (!actor) return errorResult("Please sign in first.", "unauthenticated");
    const request = sessionReadInputSchema.safeParse(input);
    if (!request.success) return errorResult("Provide a valid session ID.", "invalid_input");
    try {
      return jsonResult(
        await readSessionBrief(supabaseForUser(ctx), request.data.session_id, actor),
      );
    } catch (error) {
      return sessionGuidanceFailure(error);
    }
  },
});
