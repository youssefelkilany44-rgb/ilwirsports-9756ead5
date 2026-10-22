import { getRequest } from "@tanstack/react-start/server";
import type { ToolContext } from "@lovable.dev/mcp-js";
import { errorResult } from "./_admin";
import { maskEmail, maskPhone } from "./_mask";

const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const phonePattern = /(?:\+?\d[\d\s().-]{7,}\d)/g;

export function requestMatchesStaffContext(ctx: ToolContext): boolean {
  try {
    const token = ctx.getToken();
    if (!ctx.isAuthenticated() || !token || !ctx.getUserId()) return false;
    return getRequest().headers.get("authorization") === `Bearer ${token}`;
  } catch {
    return false;
  }
}

export function maskPulseText(value: unknown, maxLength = 160): string | null {
  if (typeof value !== "string") return null;
  return value
    .replace(emailPattern, (email) => maskEmail(email) ?? "[email]")
    .replace(phonePattern, (phone) => maskPhone(phone) ?? "[phone]")
    .slice(0, maxLength);
}

function safeSessionHref(value: unknown): string | null {
  return typeof value === "string" && /^\/sessions\/[0-9a-f-]{36}$/i.test(value) ? value : null;
}

export function safePulseEvent(event: any) {
  if (!event || typeof event !== "object") return null;
  if (typeof event.id !== "string" || typeof event.ts !== "string" || typeof event.source !== "string") return null;
  return {
    id: event.id.slice(0, 240),
    ts: event.ts,
    source: event.source.slice(0, 80),
    action: maskPulseText(event.action),
    user_id: typeof event.user_id === "string" ? event.user_id : null,
    display_name: maskPulseText(event.display_name),
    username: maskPulseText(event.username, 80),
    city: maskPulseText(event.city, 120),
    entity_href: safeSessionHref(event.entity_href),
    entity_label: maskPulseText(event.entity_label, 120),
    severity: event.severity === "warn" || event.severity === "urgent" ? event.severity : "info",
  };
}

export function safePulseSummary(summary: any) {
  if (!summary || typeof summary !== "object") return null;
  const count = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 0);
  return {
    onlineNow: count(summary.onlineNow),
    active7d: count(summary.active7d),
    newToday: count(summary.newToday),
    new7d: count(summary.new7d),
    onboardingCompletedToday: count(summary.onboardingCompletedToday),
    legacyOnboardedUnknownAt: count(summary.legacyOnboardedUnknownAt),
    firstAttendanceToday: count(summary.firstAttendanceToday),
    openSupport: count(summary.openSupport),
    pendingPaymentsAggregate: count(summary.pendingPaymentsAggregate),
    urgentSafety: count(summary.urgentSafety),
    scope: summary.scope === "all_accounts" ? "all_accounts" : "real_only",
    generatedAt: typeof summary.generatedAt === "string" ? summary.generatedAt : null,
    windowStart: typeof summary.windowStart === "string" ? summary.windowStart : null,
    windowEnd: typeof summary.windowEnd === "string" ? summary.windowEnd : null,
    freshness: summary.freshness === "manual" ? "manual" : "polling_30s",
  };
}

export function pulseFailureResult(error: unknown, action: string) {
  const status = typeof error === "object" && error ? (error as { status?: unknown }).status : null;
  const message = error instanceof Error ? error.message : "";
  if (status === 401 || /unauthori[sz]ed/i.test(message)) {
    return errorResult("Sign in again to use this tool.", "unauthenticated");
  }
  if (status === 403 || /forbidden|staff access required/i.test(message)) {
    return errorResult("Staff access is required to view this data.", "not_permitted");
  }
  if (/role check failed/i.test(message)) {
    return errorResult("Staff access could not be verified right now.", "role_check_failed");
  }
  return errorResult(`Could not load ${action}.`, "pulse_read_failed");
}

export function authContextMismatchResult() {
  return errorResult("The authenticated MCP identity does not match the active request.", "auth_context_mismatch");
}
