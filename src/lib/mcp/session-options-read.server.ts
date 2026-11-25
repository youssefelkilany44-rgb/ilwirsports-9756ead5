import {
  SESSION_OPTIONS_SPORT_LIMIT,
  projectSessionOptions,
  sessionOptionSportRowSchema,
  sessionOptionsInputSchema,
  sessionOptionsSchema,
  type SessionOptionSportRow,
} from "./session-options-contracts.server";

export const SESSION_OPTIONS_SPORT_COLUMNS = "id,name,slug";
interface Query extends PromiseLike<unknown> {
  order(column: string, options: { ascending: boolean }): Query;
  limit(value: number): Query;
}
export interface SessionOptionsReadClient {
  from(table: "sports"): unknown;
}
export class SessionOptionsReadError extends Error {
  constructor(readonly code: "read_failed" | "read_incomplete") {
    super(code);
    this.name = "SessionOptionsReadError";
  }
}
const incomplete = () => new SessionOptionsReadError("read_incomplete");
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** One bounded sports query using the caller's client/RLS. No privileged client,
 * fallback data, host eligibility lookup or creation operation belongs here. */
export async function readSessionOptions(client: SessionOptionsReadClient, input: unknown) {
  const request = sessionOptionsInputSchema.safeParse(input);
  if (!request.success) throw incomplete();
  let receipt: unknown;
  try {
    const table = client.from("sports") as {
      select(columns: string, options: { count: "exact" }): Query;
    };
    receipt = await table
      .select(SESSION_OPTIONS_SPORT_COLUMNS, { count: "exact" })
      .order("name", { ascending: true })
      .order("id", { ascending: true })
      .limit(SESSION_OPTIONS_SPORT_LIMIT + 1);
  } catch {
    throw new SessionOptionsReadError("read_failed");
  }
  if (!record(receipt) || !Object.hasOwn(receipt, "error")) throw incomplete();
  if (receipt.error !== null) {
    if (record(receipt.error)) throw new SessionOptionsReadError("read_failed");
    throw incomplete();
  }
  if (
    !Object.hasOwn(receipt, "data") ||
    !Object.hasOwn(receipt, "count") ||
    !Array.isArray(receipt.data) ||
    typeof receipt.count !== "number" ||
    !Number.isSafeInteger(receipt.count) ||
    receipt.count < 0 ||
    receipt.count > SESSION_OPTIONS_SPORT_LIMIT ||
    receipt.data.length !== receipt.count
  )
    throw incomplete();
  const rows: SessionOptionSportRow[] = [];
  const ids = new Set<string>();
  for (const raw of receipt.data) {
    if (!record(raw) || !["id", "name", "slug"].every((key) => Object.hasOwn(raw, key)))
      throw incomplete();
    const row = sessionOptionSportRowSchema.safeParse(raw);
    if (!row.success || ids.has(row.data.id)) throw incomplete();
    ids.add(row.data.id);
    rows.push(row.data);
  }
  // Preserve the database's name ordering and its ID tie-break; do not replace
  // its collation with a different client-side sort or silently deduplicate.
  const checked = sessionOptionsSchema.safeParse(projectSessionOptions(rows, request.data));
  if (!checked.success) throw incomplete();
  return checked.data;
}
