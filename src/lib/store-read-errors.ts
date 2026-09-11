type QueryResult = { error?: { message?: string | null } | null } | null | undefined;

/** Fail closed so an admin screen cannot present a database outage as zero data. */
export function throwIfStoreReadFailed(result: QueryResult, label: string): void {
  const error = result?.error;
  if (!error) return;
  const message =
    typeof error.message === "string" && error.message ? error.message : "read failed";
  throw new Error(`${label}: ${message}`);
}
