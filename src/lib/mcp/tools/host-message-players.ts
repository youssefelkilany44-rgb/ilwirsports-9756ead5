import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostMessagePlayers, hostToolResult } from "@/lib/session-host-ops.server";

export default defineTool({
  name: "host_message_players",
  title: "Host: send a note to my players",
  description:
    "Host (or admin) only. Sends a short note (max 500 characters) to everyone joined or waitlisted on a session you host — posted in the session chat, saved in session history and pushed as a notification. Refused while the session is locked or cancelled. Pass a client_request_id (UUID) to make retries safe. dry_run=true previews the recipient count without sending. Write only what the owner asked to say.",
  inputSchema: {
    session_id: z.string().uuid(),
    message: z.string().trim().min(1).max(500),
    client_request_id: z.string().uuid().optional(),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  handler: async (input, ctx) => hostToolResult(await hostMessagePlayers(ctx, input), "player_update"),
});
