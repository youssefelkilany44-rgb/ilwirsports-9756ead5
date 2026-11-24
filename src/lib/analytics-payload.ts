/**
 * Copy a bounded, JSON-safe payload before any observer can mutate it.
 * Analytics is not an error log, message archive, or credential transport.
 */
const PRIVATE_KEY = /^(?:__proto__|constructor|prototype|__analytics|password|passwd|secret|authorization|cookie|cookies|email|email_address|phone|phone_number|full_name|display_name|message|raw_message|message_body|private_message|chat_body|stack|access_token|refresh_token|auth_token|token)$/i;
const PRIVATE_SUFFIX = /(?:password|secret|authorization|cookie|email|phone|access_token|refresh_token)$/i;
const PATH_KEY = /^(?:path|route|url|href|src|referrer|redirect|return_to)$/i;
const EMAIL_VALUE = /[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)+/i;
const MAX_DEPTH = 4;
const MAX_KEYS = 32;
const MAX_ARRAY = 20;
const MAX_STRING = 256;

export function snapshotAnalyticsProps(
  props?: Record<string, unknown>,
): Record<string, unknown> | undefined {
  if (!props) return undefined;
  const seen = new Set<object>();
  function copy(value: unknown, depth: number, key = ""): unknown {
    if (value === null || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    if (typeof value === "string") {
      if (EMAIL_VALUE.test(value) || /^Bearer\s/i.test(value) ||
          /^eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\./.test(value)) return "[redacted]";
      if (PATH_KEY.test(key)) {
        // Query strings/fragments commonly carry login, receipt or invite
        // capabilities. Retain the route/source, never those capabilities.
        return value.split(/[?#]/, 1)[0].slice(0, MAX_STRING);
      }
      return value.slice(0, MAX_STRING);
    }
    if (typeof value !== "object" || depth > MAX_DEPTH || seen.has(value)) return undefined;
    seen.add(value);
    if (Array.isArray(value)) {
      const result = value.slice(0, MAX_ARRAY).map((item) => copy(item, depth + 1) ?? null);
      return Object.freeze(result);
    }
    const result: Record<string, unknown> = {};
    for (const [childKey, childValue] of Object.entries(value).slice(0, MAX_KEYS)) {
      if (PRIVATE_KEY.test(childKey) || PRIVATE_SUFFIX.test(childKey) ||
          childKey.startsWith("__dedupe_")) continue;
      const next = copy(childValue, depth + 1, childKey);
      if (next !== undefined) result[childKey] = next;
    }
    return Object.freeze(result);
  }
  try {
    const result = copy(props, 0) as Record<string, unknown> | undefined;
    if (result && JSON.stringify(result).length > 8_192) {
      return Object.freeze({ analytics_payload_omitted: "size_limit" });
    }
    return result;
  } catch {
    return Object.freeze({ analytics_payload_omitted: "invalid_payload" });
  }
}
