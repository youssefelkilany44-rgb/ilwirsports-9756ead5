/**
 * Safe staff-facing projection of committed import drafts.
 * Imported supplier claims never authorize selling price, on-hand stock
 * or immediate publication. Do not return raw metadata or source URLs
 * which may contain partner tokens or identifying query parameters.
 */
export type ImportHistoryRecord = {
  id: string;
  title: string;
  slug: string;
  status: string | null;
  is_active: boolean | null;
  created_at: string | null;
  updated_at: string | null;
  metadata: unknown;
};

export type ImportDraftHistorySummary = {
  requestId: string;
  productId: string;
  title: string;
  slug: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
  sourceHost: string | null;
  sourceProvider: string | null;
  extractor: string | null;
  blockerCount: number;
  warningCount: number;
  mustReviewBeforePublishing: boolean;
};

function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown> : {};
}

export function summarizeImportDraftHistory(
  records: readonly ImportHistoryRecord[],
): ImportDraftHistorySummary[] {
  return records.flatMap((record) => {
    const meta = obj(record.metadata);
    const receipt = obj(meta.import_request);
    if (receipt.version !== 1 || typeof receipt.payload_hash !== "string") return [];
    const source = obj(meta.import);
    const rawUrl = source.source_url;
    let sourceHost: string | null = null;
    try {
      if (typeof rawUrl === "string") {
        const parsed = new URL(rawUrl);
        if (parsed.protocol === "https:") sourceHost = parsed.hostname;
      }
    } catch { /* Imported source may have been removed; never leak it. */ }
    const blockers = source.publish_blockers;
    const warnings = source.extraction_warnings;
    return [{
      requestId: record.id,
      productId: record.id,
      title: record.title,
      slug: record.slug,
      status: record.status ?? (record.is_active ? "published" : "draft"),
      createdAt: record.created_at,
      updatedAt: record.updated_at,
      sourceHost,
      sourceProvider: typeof source.provider === "string" ? source.provider : null,
      extractor: typeof source.extractor === "string" ? source.extractor : null,
      blockerCount: Array.isArray(blockers) ? blockers.length : 0,
      warningCount: Array.isArray(warnings) ? warnings.length : 0,
      mustReviewBeforePublishing: !record.is_active || (Array.isArray(blockers) && blockers.length > 0),
    }];
  });
}
