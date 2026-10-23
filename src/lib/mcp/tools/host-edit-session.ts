import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { hostEditSession, hostToolResult } from "@/lib/session-host-ops.server";

const isoDate = z
  .string()
  .max(40)
  .refine((s) => !Number.isNaN(Date.parse(s)), "Must be an ISO 8601 date-time");

export default defineTool({
  name: "host_edit_session",
  title: "Host: edit my session",
  description:
    "Host (or admin) only. Edit title, description, start/end time, venue name/address, capacity, fee, public/private visibility or the share-link name (slug) of a session you host. Renaming the link never breaks old links — they keep opening this session. When the time changes, offer a matching link like name-9-00pm-to-11-00pm. Same rules as the app: cancelled sessions can't be edited; once a session has started its time, capacity and fee are locked; capacity can't drop below players already joined; a paid fee needs a payment QR set in the app. Every change is logged to the session history and joined players are notified for time/capacity/fee changes. Use dry_run=true to preview first. Only send fields the owner asked to change.",
  inputSchema: {
    session_id: z.string().uuid(),
    patch: z
      .object({
        title: z.string().trim().min(3).max(120).optional(),
        description: z.string().trim().max(2000).nullable().optional(),
        start_at: isoDate.optional(),
        end_at: isoDate.nullable().optional(),
        venue_name: z.string().trim().max(200).nullable().optional(),
        venue_address: z.string().trim().max(500).nullable().optional(),
        capacity: z.number().int().min(2).max(200).optional(),
        fee_cents: z.number().int().min(0).max(100000).optional(),
        visibility: z.enum(["public", "private"]).optional(),
        slug: z
          .string()
          .trim()
          .min(3)
          .max(60)
          .optional()
          .describe(
            "New share-link name, e.g. 'seri-riana-futsal-9-00pm-to-11-00pm'. The old link keeps opening this session forever. Suggest one with the session time.",
          ),
      })
      .strict()
      .refine((p) => Object.keys(p).length > 0, "No fields to update"),
    dry_run: z.boolean().default(false),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async (input, ctx) => hostToolResult(await hostEditSession(ctx, input), "session_edit"),
});
