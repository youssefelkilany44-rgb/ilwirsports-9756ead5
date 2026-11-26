import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser, errorResult, jsonResult } from "./_admin";
import {
  sessionReaderIdentity,
  sessionReadInputSchema,
  sessionReadInputShape,
} from "../session-guidance-identity.server";
import {
  mySessionDetailSchema,
  readMySessionDetail,
  sessionGuidanceFailure,
} from "../session-guidance-read.server";

export default defineTool({
  name: "get_my_session_detail",
  title: "Get my session detail",
  description:
    "Read-only details and cross-checked, bounded caller-visible participant statuses for a session the signed-in user can view (RLS enforced). Not a transactional snapshot.",
  inputSchema: sessionReadInputShape,
  outputSchema: { detail: mySessionDetailSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    const actor = sessionReaderIdentity(ctx);
    if (!actor) return errorResult("Please sign in first.", "unauthenticated");
    const request = sessionReadInputSchema.safeParse(input);
    if (!request.success) return errorResult("Provide a valid session ID.", "invalid_input");
    try {
      return jsonResult(
        await readMySessionDetail(supabaseForUser(ctx), request.data.session_id),
        "detail",
      );
    } catch (error) {
      return sessionGuidanceFailure(error);
    }
  },
});
