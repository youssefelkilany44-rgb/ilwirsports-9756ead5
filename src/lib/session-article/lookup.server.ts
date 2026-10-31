import { APP_ORIGIN } from "@/lib/routes";
import type { SessionArticleStatus } from "@/lib/recap-story";

/**
 * Spec 023 FR-024 — the public state of a session's automatic story article.
 * Shared by the MCP tools and (later) the session page. Fails soft: a missing
 * `articles.session_id` column or any query error reads as "none", never as a raw error.
 */
export type { SessionArticleStatus } from "@/lib/recap-story";

export type SessionArticleSummary = {
  article_url: string | null;
  article_status: SessionArticleStatus;
  index_reason?: string;
};

export type SessionArticleRow = {
  id?: unknown;
  slug?: unknown;
  title?: unknown;
  excerpt?: unknown;
  status?: unknown;
  metadata?: unknown;
};

/** Anything with a `from(table)` builder: the caller's own client (RLS applies) or the service client. */
export type SessionArticleClient = { from: (table: string) => any };

const ARTICLE_COLUMNS = "id, slug, title, excerpt, status, metadata";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Pure mapping from an `articles` row to the public article status (FR-024). */
export function articleStatusFromRow(
  row: Pick<SessionArticleRow, "status" | "metadata"> | null | undefined,
): { article_status: SessionArticleStatus; index_reason?: string } {
  if (!row) return { article_status: "none" };
  if (row.status === "draft") return { article_status: "private_draft" };
  if (row.status !== "published") return { article_status: "none" };

  const meta = isRecord(row.metadata) ? row.metadata : {};
  if (meta.indexable === true) return { article_status: "live_indexed" };
  if (meta.ai_status === "pending" && !("indexable" in meta)) return { article_status: "pending" };

  const reason =
    typeof meta.index_reason === "string" && meta.index_reason.trim()
      ? meta.index_reason.trim()
      : "unknown";
  return { article_status: "live_noindex", index_reason: reason };
}

/** Summary for a loaded row (or null when there is none). The draft URL is never advertised. */
export function summarizeSessionArticleRow(row: SessionArticleRow | null): SessionArticleSummary {
  const mapped = articleStatusFromRow(row);
  const slug = typeof row?.slug === "string" ? row.slug.trim() : "";
  const hasPublicUrl =
    mapped.article_status !== "private_draft" && mapped.article_status !== "none" && slug !== "";
  return {
    article_url: hasPublicUrl ? `${APP_ORIGIN}/blog/${encodeURIComponent(slug)}` : null,
    ...mapped,
  };
}

/** The session's article row, or null when there is none or the lookup cannot be read. Never throws. */
export async function loadSessionArticleRow(
  client: SessionArticleClient,
  sessionId: string,
): Promise<SessionArticleRow | null> {
  const outcome = await loadSessionArticleRowOutcome(client, sessionId);
  return outcome.state === "found" ? outcome.row : null;
}

/**
 * 027 T041 — the same read, but a failed lookup is distinguishable from an absent article.
 * The recap must not tell a player "no story" because the database was briefly unreachable.
 */
export type SessionArticleLookup =
  | { state: "found"; row: SessionArticleRow }
  | { state: "absent" }
  | { state: "failed" };

export async function loadSessionArticleRowOutcome(
  client: SessionArticleClient,
  sessionId: string,
): Promise<SessionArticleLookup> {
  try {
    const { data, error } = await client
      .from("articles")
      .select(ARTICLE_COLUMNS)
      .eq("session_id", sessionId)
      .maybeSingle();
    if (error) return { state: "failed" };
    if (!isRecord(data)) return { state: "absent" };
    return { state: "found", row: data as SessionArticleRow };
  } catch {
    return { state: "failed" };
  }
}

/** Public summary for a session. Never throws and never returns a raw database error. */
export async function getSessionArticleSummary(
  client: SessionArticleClient,
  sessionId: string,
): Promise<SessionArticleSummary> {
  return summarizeSessionArticleRow(await loadSessionArticleRow(client, sessionId));
}
