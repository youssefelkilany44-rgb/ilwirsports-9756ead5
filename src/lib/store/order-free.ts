/** Free claims are real orders but do not move money. */
export function orderIsFree(order: { payment_mode?: string | null } | null | undefined): boolean {
  return (
    String(order?.payment_mode ?? "")
      .trim()
      .toLowerCase() === "free"
  );
}
