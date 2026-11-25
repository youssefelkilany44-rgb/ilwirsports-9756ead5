import { z } from "zod";
import { shareUrl } from "@/lib/routes";
import { SESSION_SLUG_REGEX } from "@/lib/slug";
import {
  HOST_NOT_ON_ROSTER_NOTE,
  HOST_ROSTER_LIMIT,
  HOST_ROSTER_NAME_LIMIT,
  HOST_ROSTER_TITLE_LIMIT,
} from "@/lib/session-host-roster";
import { hostReadFailure } from "./host-read-contracts.server";

const count = z.number().int().nonnegative().safe().max(HOST_ROSTER_LIMIT);

export const hostRosterSchema = z
  .object({
    session_id: z.string().uuid(),
    title: z
      .string()
      .min(1)
      .max(HOST_ROSTER_TITLE_LIMIT)
      .refine((value) => value.trim().length > 0),
    host_plays: z.boolean(),
    host_on_roster: z.boolean(),
    host_note: z.literal(HOST_NOT_ON_ROSTER_NOTE).nullable(),
    share_link: z.string().url().max(400),
    capacity: z.number().int().positive().safe(),
    joined_count: count,
    waitlist_count: count,
    players: z
      .array(
        z
          .object({
            display_name: z.string().max(HOST_ROSTER_NAME_LIMIT).nullable(),
            handle: z.string().max(HOST_ROSTER_NAME_LIMIT).nullable(),
            status: z.enum(["joined", "attended", "waitlist"]),
            is_host: z.boolean(),
          })
          .strict(),
      )
      .max(HOST_ROSTER_LIMIT),
  })
  .strict()
  .superRefine((value, ctx) => {
    const invalid = (path: Array<string | number>, message: string) =>
      ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });
    const hostRows = value.players.filter((player) => player.is_host).length;
    if (hostRows > 1 || value.host_on_roster !== (hostRows === 1)) {
      invalid(["host_on_roster"], "Host presence does not match the roster");
    }
    const expectedNote = value.host_plays && !value.host_on_roster ? HOST_NOT_ON_ROSTER_NOTE : null;
    if (value.host_note !== expectedNote)
      invalid(["host_note"], "Host guidance does not match the roster");
    const joined = value.players.filter(
      (player) => player.status === "joined" || player.status === "attended",
    ).length;
    const waitlisted = value.players.filter((player) => player.status === "waitlist").length;
    if (value.joined_count !== joined)
      invalid(["joined_count"], "Joined count does not match the roster");
    if (value.waitlist_count !== waitlisted)
      invalid(["waitlist_count"], "Waitlist count does not match the roster");
    // Over-capacity evidence remains visible; do not invent an occupancy clamp.
    const idLink = shareUrl.sessionById(value.session_id);
    if (value.share_link !== idLink) {
      const prefix = shareUrl.join("");
      const slug = value.share_link.startsWith(prefix) ? value.share_link.slice(prefix.length) : "";
      if (!SESSION_SLUG_REGEX.test(slug) || value.share_link !== shareUrl.join(slug)) {
        invalid(["share_link"], "Invalid canonical roster link");
      }
    }
  });

/** Enforce the concrete public shape and requested session before SDK serialization. */
export function hostRosterResult(payload: unknown, requestedSessionId: string) {
  const checked = hostRosterSchema.safeParse(payload);
  if (
    !checked.success ||
    checked.data.session_id.toLowerCase() !== requestedSessionId.toLowerCase()
  ) {
    return hostReadFailure("read_incomplete");
  }
  return {
    content: [{ type: "text" as const, text: JSON.stringify(checked.data) }],
    structuredContent: { roster: checked.data },
  };
}
