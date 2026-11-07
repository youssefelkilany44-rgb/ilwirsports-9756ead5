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
    "Host (or admin) only. Edit title, description, start/end time, venue name/address, capacity, fee, public/private visibility or slug. To change host participation/team/position, use host_seat_myself with team_index and slot (if needed) or pick_my_lineup_spot after get_session_lineup; this tool does NOT silently assign a team or position. For existing sessions, the web app provides Manage Session → Format → Your team & position. Renaming slug preserves old links. Cancelled sessions cannot be edited; after kickoff times/capacity/fee are locked. Capacity cannot drop below joined players. A paid fee needs a verified QR. Edits are logged and material changes notify players. Use dry_run=true to preview first. Only send fields the owner asked to change.",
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
