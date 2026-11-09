/**
 * Spec 036: durable, private editorial planning memory.
 *
 * The agent can decide autonomously within the article domain, but this is
 * evidence-based state, not a vector store that blindly trusts external text.
 * Inputs are bounded, public source identifiers; never persist player emails,
 * phone numbers, private session details or payment/attendance records.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";

export type AgentTopicKind = "product" | "session" | "review" | "hub" | "research";
export type AgentMemoryState = "research" | "deferred" | "draft" | "published" | "withdrawn";
export type AgentMemoryEntry = {
  key: string;
  kind: AgentTopicKind;
  state: AgentMemoryState;
  sourceIds?: string[];
  keywords?: string[];
  action: string;
  reason?: string | null;
  canonicalUrl?: string | null;
  retryHours?: number | null;
};

const allowedHost = "https://ilwirsports.app";
export function normalizedMemoryEntry(input: AgentMemoryEntry, now = new Date()): Record<string, unknown> {
  const key = input.key.trim().toLowerCase();
  if (!/^(product|session|review|hub|research):[a-z0-9][a-z0-9:_-]{2,200}$/.test(key)) {
    throw new Error("Invalid editorial memory topic key");
  }
  if (input.key.length > 220 || input.action.length > 160 || !input.action.trim()) {
    throw new Error("Invalid editorial memory action");
  }
  const canonical = (input.canonicalUrl ?? "").trim();
  if (canonical) {
    const url = new URL(canonical);
    if (url.origin !== allowedHost || !url.pathname.startsWith("/blog/")) {
      throw new Error("Editorial memory canonical must be a public ILWIR blog URL");
    }
  }
  const publicIds = (input.sourceIds ?? []).slice(0, 5)
    .filter((v) => /^[0-9a-f]{8}-[0-9a-f-]{25,38}$/i.test(v));
  const keywords = (input.keywords ?? []).slice(0, 8)
    .map((k) => k.trim().replace(/\s+/g, " ").slice(0, 100))
    .filter((k) => k.length >= 3 && /^[\p{L}\p{N}\s\-&+'.,]+$/u.test(k));
  const retryHours = input.retryHours != null && Number.isFinite(input.retryHours)
    ? Math.min(168, Math.max(1, Math.round(input.retryHours))) : null;
  return {
    topic_key: key,
    kind: input.kind,
    state: input.state,
    source_ids: publicIds,
    keywords,
    last_action: input.action.trim(),
    last_reason: input.reason ? input.reason.slice(0, 320) : null,
    canonical_url: canonical || null,
    checked_at: now.toISOString(),
    next_review_at: retryHours ? new Date(now.getTime() + retryHours * 3_600_000).toISOString() : null,
  };
}

export async function rememberArticleDecision(
  entry: AgentMemoryEntry,
  db: typeof supabaseAdmin = supabaseAdmin,
): Promise<"stored" | "unavailable"> {
  const value = normalizedMemoryEntry(entry);
  const { error } = await db.from("article_agent_memory" as never)
    .upsert(value as never, { onConflict: "topic_key" });
  if (error) {
    // Do not make article publication depend on optional observability.
    // The caller also reports that memory is unavailable to the dashboard.
    console.error("[article-agent] private memory unavailable", error.code ?? "db_error");
    return "unavailable";
  }
  return "stored";
}

export function topicKey(kind: AgentTopicKind, id: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f-]{25,38}$/i.test(id)) throw new Error("Invalid article source ID");
  return `${kind}:${id.toLowerCase()}`;
}
