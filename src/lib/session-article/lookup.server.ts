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
  session_id?: unknown;
  slug?: unknown;
  title?: unknown;
  excerpt?: unknown;
  status?: unknown;
  metadata?: unknown;
};

/** Anything with a `from(table)` builder: the caller's own client (RLS applies) or the service client. */
export type SessionArticleClient = {
  from(table: "articles"): unknown;
};

type SessionArticleQuery = {
  select(columns: string): {
    eq(column: string, value: string): { maybeSingle(): PromiseLike<unknown> };
  };
};

const ARTICLE_COLUMNS = "id, slug, title, excerpt, status, metadata";
const STRICT_ARTICLE_COLUMNS = "id, session_id, slug, title, excerpt, status, metadata";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** MCP reads must distinguish a complete absence from a failed/partial receipt.
 * The default UI lookup and all article status/indexing rules stay unchanged.
 */
function strictArticleRow(value: unknown, sessionId: string): SessionArticleRow | null {
  if (
    !isRecord(value) ||
    !["id", "session_id", "slug", "title", "excerpt", "status", "metadata"].every((key) =>
      Object.hasOwn(value, key),
    )
  )
    return null;
  if (
    typeof value.id !== "string" ||
    !UUID.test(value.id) ||
    typeof value.session_id !== "string" ||
    !UUID.test(value.session_id) ||
    value.session_id.toLowerCase() !== sessionId.toLowerCase()
  )
    return null;
  for (const [key, limit] of [
    ["slug", 500],
    ["title", 1000],
    ["excerpt", 10000],
  ] as const) {
    const field = value[key];
    if (key === "excerpt" && field === null) continue;
    if (typeof field !== "string" || field.length > limit) return null;
  }
  if ([".", ".."].includes((value.slug as string).trim())) return null;
  if (
    typeof value.status !== "string" ||
    !["draft", "published", "scheduled", "archived"].includes(value.status)
  )
    return null;
  if (value.metadata !== null && !isRecord(value.metadata)) return null;
  const metadata = value.metadata;
  if (isRecord(metadata)) {
    if (
      Object.hasOwn(metadata, "indexable") &&
      metadata.indexable !== null &&
      typeof metadata.indexable !== "boolean"
    )
      return null;
    for (const [key, limit] of [
      ["ai_status", 100],
      ["index_reason", 1000],
    ] as const) {
      if (
        Object.hasOwn(metadata, key) &&
        metadata[key] !== null &&
        (typeof metadata[key] !== "string" || metadata[key].length > limit)
      )
        return null;
    }
  }
  return {
    id: value.id,
    session_id: value.session_id,
    slug: value.slug,
    title: value.title,
    excerpt: value.excerpt,
    status: value.status,
    metadata:
      metadata === null
        ? null
        : Object.fromEntries(
            ["indexable", "ai_status", "index_reason"]
              .filter((key) => Object.hasOwn(metadata, key))
              .map((key) => [key, metadata[key]]),
          ),
  };
}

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
  options: { integrity?: "mcp" } = {},
): Promise<SessionArticleLookup> {
  try {
    const strict = options.integrity === "mcp";
    if (strict && (typeof sessionId !== "string" || !UUID.test(sessionId)))
      return { state: "failed" };
    const table = client.from("articles") as SessionArticleQuery;
    const receipt = await table
      .select(strict ? STRICT_ARTICLE_COLUMNS : ARTICLE_COLUMNS)
      .eq("session_id", sessionId)
      .maybeSingle();
    const { data, error } = receipt as { data: unknown; error: unknown };
    if (strict) {
      if (error !== null) return { state: "failed" };
      if (data === null) return { state: "absent" };
      const row = strictArticleRow(data, sessionId);
      return row ? { state: "found", row } : { state: "failed" };
    }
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
