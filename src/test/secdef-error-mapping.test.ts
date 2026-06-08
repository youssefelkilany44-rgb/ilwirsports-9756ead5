import { describe, it, expect } from "vitest";
import { getFriendlyDataError } from "@/lib/data-errors";

/**
 * Regression: every SECURITY DEFINER friendly throw used by the
 * host_*/join_session/admin_* functions must map to a non-UNKNOWN code
 * so the UI never surfaces a raw pg error string to the user.
 */
const SECDEF_MESSAGES = [
  "Not authenticated",
  "Only host",
  "Only the host can moderate participants",
  "Admin access required",
  "Host approval required to join this private session",
  "Not allowed",
  "Not authorized",
  "Invalid or expired invite",
  "new row violates row-level security policy for table sessions",
  "permission denied for function admin_broadcast_notification",
];

describe("SECURITY DEFINER error mapping", () => {
  for (const msg of SECDEF_MESSAGES) {
    it(`maps "${msg}" to a friendly code`, () => {
      const mapped = getFriendlyDataError(new Error(msg));
      expect(mapped.code).not.toBe("UNKNOWN");
      expect(mapped.userMessage.length).toBeGreaterThan(0);
      expect(mapped.userMessage).not.toMatch(/permission denied for/i);
    });
  }
});
