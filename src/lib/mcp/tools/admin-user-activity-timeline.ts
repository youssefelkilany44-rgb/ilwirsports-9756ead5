import { getRequest } from "@tanstack/react-start/server";
import { defineTool, type ToolContext } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { getPlayerActivity } from "@/lib/admin-player-command.functions";
import { listUserJourney } from "@/lib/admin-user-journey.functions";
import { isWorshipContext } from "@/lib/worship-privacy";
import { errorResult, jsonResult } from "./_admin";
import { maskEmail, maskPhone } from "./_mask";

const contactEmail = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const contactPhone = /(?:\+?\d[\d\s().-]{7,}\d)/g;

function maskContactText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  return value
    .replace(contactEmail, (email) => maskEmail(email) ?? "[email]")
    .replace(contactPhone, (phone) => maskPhone(phone) ?? "[phone]");
}

function requestMatchesContext(ctx: ToolContext): boolean {
  try {
    const token = ctx.getToken();
    const userId = ctx.getUserId();
    if (!ctx.isAuthenticated() || !token || !userId) return false;
    return getRequest().headers.get("authorization") === `Bearer ${token}`;
  } catch {
    return false;
  }
}

function safeHref(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

function journeyEvent(event: any) {
  if (!event || typeof event !== "object") return null;
  const label = typeof event.label === "string" ? event.label : "";
  const path = typeof event.path === "string" ? event.path : label.replace(/^Viewed\s+/i, "");
  if (event.source === "analytics_page" && isWorshipContext(path)) return null;
  if (typeof event.source !== "string" || typeof event.id !== "string") return null;
  return {
    occurred_at: typeof event.occurred_at === "string" ? event.occurred_at : null,
    source: event.source,
    id: event.id,
    kind: typeof event.kind === "string" ? event.kind : "activity",
    label: maskContactText(label),
    ref_table: typeof event.ref_table === "string" ? event.ref_table : null,
    ref_id: typeof event.ref_id === "string" ? event.ref_id : null,
    actor: {
      id: typeof event.actor?.id === "string" ? event.actor.id : null,
      display_name: maskContactText(event.actor?.display_name),
    },
  };
}

function playerActivityEvent(event: any) {
  if (!event || typeof event !== "object") return null;
  return {
    ts: typeof event.ts === "string" ? event.ts : null,
    source: typeof event.source === "string" ? event.source : "activity",
    action: maskContactText(event.action),
    status: maskContactText(event.status),
    entity_label: maskContactText(event.entity_label),
    entity_href: safeHref(event.entity_href),
  };
}

function failureResult(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const status = typeof error === "object" && error ? (error as { status?: unknown }).status : null;
  if (status === 401 || /unauthori[sz]ed/i.test(message)) {
    return errorResult("Sign in again to use this tool.", "unauthenticated");
  }
  if (status === 403 || /admin access required|forbidden/i.test(message)) {
    return errorResult("Admin access is required to view this timeline.", "not_permitted");
  }
  return errorResult("Could not load the member activity timeline.", "activity_timeline_failed");
}

export default defineTool({
  name: "admin_user_activity_timeline",
  title: "Admin: member activity timeline",
  description:
    "Admin-only, read-only member timeline. Combines the durable-audited user journey and staff activity records. Contact values are omitted or masked; worship analytics are never returned. Provide a reason of at least eight characters.",
  inputSchema: {
    user_id: z.string().uuid(),
    reason: z.string().trim().min(8).max(500).describe("Why this member timeline is needed; recorded in MCP call telemetry."),
    cursor: z.string().max(512).nullable().optional(),
    journey_limit: z.number().int().min(1).max(50).default(25),
    activity_limit: z.number().int().min(1).max(200).default(100),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ user_id, cursor, journey_limit, activity_limit }, ctx) => {
    if (!requestMatchesContext(ctx)) {
      return errorResult("The authenticated MCP identity does not match the active request.", "auth_context_mismatch");
    }

    try {
      // listUserJourney owns admin authorization and the one durable read/denial audit row.
      // Its server-function middleware reads the same request bearer checked above.
      const journey = await listUserJourney({
        data: { userId: user_id, cursor: cursor ?? null, limit: journey_limit },
      });
      const activity = await getPlayerActivity({ data: { userId: user_id, limit: activity_limit } });

      return jsonResult({
        user_id,
        journey: {
          events: (journey.events ?? []).map(journeyEvent).filter(Boolean),
          nextCursor: journey.nextCursor ?? null,
          partial: Array.isArray(journey.partial) ? journey.partial : [],
        },
        activity: {
          events: (activity.events ?? []).map(playerActivityEvent).filter(Boolean),
          truncated: !!activity.truncated,
        },
      });
    } catch (error) {
      return failureResult(error);
    }
  },
});
