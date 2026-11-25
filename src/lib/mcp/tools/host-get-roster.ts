import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostGetRoster } from "@/lib/session-host-ops.server";
import { hostReadFailure } from "../host-read-contracts.server";
import { hostRosterResult, hostRosterSchema } from "../host-roster-contracts.server";

export default defineTool({
  name: "host_get_roster",
  title: "Host: see who joined my session",
  description:
    "Host (or admin) only. Returns one complete roster with display names, handles, joined / attended / waitlist status and counts. Supports up to 1,000 active or waitlisted players; unavailable if complete evidence cannot be verified. Never returns phone numbers, emails, or payment details.",
  inputSchema: {
    session_id: z.string().uuid().describe("From host_list_my_sessions."),
  },
  outputSchema: { roster: hostRosterSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      const result = await hostGetRoster(ctx, input);
      if (result.ok !== true) return hostReadFailure(result.code);
      return hostRosterResult(result.data, input.session_id);
    } catch {
      return hostReadFailure("read_failed");
    }
  },
});
