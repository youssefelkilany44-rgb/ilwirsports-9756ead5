import { defineTool } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./_admin";
import {
  sessionOptionsFailure,
  sessionOptionsInputSchema,
  sessionOptionsResult,
  sessionOptionsSchema,
} from "../session-options-contracts.server";
import { readSessionOptions, SessionOptionsReadError } from "../session-options-read.server";

/** Customer onboarding: no host/admin role or host-plan approval is implied. */
export default defineTool({
  name: "host_session_options",
  title: "Host: what can I choose when creating a session?",
  description:
    "Signed-in onboarding. Returns the existing session wizard choices, caller-visible sports and their canonical pickup formats, and Football/Futsal lineup choices. A sport filter matches its name exactly ignoring case; empty means all visible sports. Complete counted reads are bounded to 1,000 sports and a 256 KiB options document; incomplete evidence is unavailable. Present these options to the host and never choose for them. These choices do not approve a host plan or create a session.",
  inputSchema: sessionOptionsInputSchema.shape,
  outputSchema: { session_options: sessionOptionsSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      if (
        ctx.isAuthenticated() !== true ||
        typeof ctx.getUserId() !== "string" ||
        !ctx.getUserId()?.trim() ||
        typeof ctx.getToken() !== "string" ||
        !ctx.getToken()?.trim()
      )
        return sessionOptionsFailure("unauthenticated");
    } catch {
      return sessionOptionsFailure("unauthenticated");
    }
    const parsed = sessionOptionsInputSchema.safeParse(input);
    if (!parsed.success) return sessionOptionsFailure("invalid_input");
    try {
      const options = await readSessionOptions(supabaseForUser(ctx), parsed.data);
      return sessionOptionsResult(options, parsed.data);
    } catch (error) {
      return sessionOptionsFailure(
        error instanceof SessionOptionsReadError ? error.code : "read_failed",
      );
    }
  },
});
