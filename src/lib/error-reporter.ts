import { supabase } from "@/integrations/supabase/client";

export type ReportPayload = {
  source: string;
  message: string;
  stack?: string | null;
  route?: string | null;
  context?: Record<string, unknown>;
};

const recent = new Map<string, number>();
const DEDUPE_MS = 30_000;

export async function reportClientError(p: ReportPayload): Promise<void> {
  try {
    const key = `${p.source}::${p.message}`;
    const now = Date.now();
    const last = recent.get(key);
    if (last && now - last < DEDUPE_MS) return;
    recent.set(key, now);

    const { data: sess } = await supabase.auth.getSession();
    const userId = sess.session?.user?.id ?? null;
    const sessionId = sess.session?.access_token
      ? sess.session.access_token.slice(-12)
      : null;

    await supabase.from("client_errors").insert({
      user_id: userId,
      session_id: sessionId,
      route: p.route ?? (typeof window !== "undefined" ? window.location.pathname : null),
      source: p.source,
      message: p.message.slice(0, 2000),
      stack: p.stack ? p.stack.slice(0, 8000) : null,
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent : null,
      context: (p.context ?? {}) as any,
    });
  } catch (e) {
    // Don't let reporter errors break the app
    console.warn("[error-reporter] failed", e);
  }
}
