/**
 * Privacy masking helpers for contact info returned by MCP tools.
 * Owners can see their own full value; support/admin views must mask.
 */

export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const [local, domain] = email.split("@");
  if (!local || !domain) return "•••";
  const head = local.slice(0, 2);
  return `${head}${"•".repeat(Math.max(1, local.length - 2))}@${domain}`;
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "•••";
  const tail = digits.slice(-3);
  return `+${"•".repeat(Math.max(3, digits.length - 3))}${tail}`;
}

/**
 * 022 Phase C / M1 — column-name patterns for the generic admin reader. A
 * column whose name contains any of these is masked whatever the table, and
 * cannot be used in a filter or order (a filter is an oracle on the value).
 */
export const MASKED_COLUMN_PATTERN =
  /email|phone|bank|holder|token|secret|address|iban|account_number|password|ip_hash|email_hash/i;

/** Exact-name redactions that do not fit the pattern above. */
const REDACTED_EXACT_COLUMNS = new Set(["swift", "tax_id", "nric", "ic_number", "passport_no"]);

export function isMaskedColumn(column: string): boolean {
  const k = column.toLowerCase();
  return MASKED_COLUMN_PATTERN.test(k) || REDACTED_EXACT_COLUMNS.has(k);
}

/**
 * Masks one cell of a masked column: email and phone keep a recognisable
 * shape, everything else (bank, token, secret, hashes, address) is redacted.
 */
export function maskCellValue(column: string, value: unknown): unknown {
  if (value == null) return value;
  const k = column.toLowerCase();
  if (typeof value !== "string") return "[redacted]";
  if (k.includes("phone")) return maskPhone(value);
  if (k.includes("email") && !k.includes("hash")) return maskEmail(value);
  return "[redacted]";
}
