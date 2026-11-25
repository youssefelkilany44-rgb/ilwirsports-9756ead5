import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostGetShareLinks } from "@/lib/session-host-ops.server";
import {
  hostReadFailure,
  hostShareLinksResult,
  hostShareLinksSchema,
} from "../host-read-contracts.server";

export default defineTool({
  name: "host_get_share_links",
  title: "Host: share links for my session",
  description:
    "Host (or admin) only. Returns the canonical https://ilwirsports.app links for a session you host: /session/<slug> and, for public sessions, /join/<slug>. If the session has no slug yet, returns the id-based link and says so.",
  inputSchema: {
    session_id: z.string().uuid(),
  },
  outputSchema: { share_links: hostShareLinksSchema },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async (input, ctx) => {
    try {
      const result = await hostGetShareLinks(ctx, input);
      if (result.ok !== true) return hostReadFailure(result.code);
      return hostShareLinksResult(result.data, input.session_id);
    } catch {
      return hostReadFailure("read_failed");
    }
  },
});
