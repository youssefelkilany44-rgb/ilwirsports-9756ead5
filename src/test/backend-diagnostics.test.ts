import { describe, expect, it } from "vitest";
import {
  inferTableFromUrl,
  isDatabaseAccessFailure,
  parseBackendFailure,
} from "@/lib/backend-diagnostics";

describe("backend request diagnostics", () => {
  it("extracts REST table names from Data API endpoints", () => {
    expect(inferTableFromUrl("https://example.test/rest/v1/session_mvp_awards?select=id")).toBe(
      "session_mvp_awards",
    );
  });

  it("classifies missing Data API grants as permission denied", () => {
    const diagnostic = parseBackendFailure({
      status: 403,
      method: "GET",
      url: "https://example.test/rest/v1/user_sport_prefs?select=user_id",
      bodyText: JSON.stringify({
        code: "42501",
        message: "permission denied for table user_sport_prefs",
        hint: "Grant SELECT on table user_sport_prefs to authenticated",
      }),
    });

    expect(diagnostic.kind).toBe("PERMISSION_DENIED");
    expect(diagnostic.table).toBe("user_sport_prefs");
    expect(diagnostic.rule).toMatch(/Data API grant|RLS/);
    expect(diagnostic.code).toBe("42501");
    expect(isDatabaseAccessFailure(diagnostic)).toBe(true);
  });

  it("classifies failed RLS write policies separately from grants", () => {
    const diagnostic = parseBackendFailure({
      status: 403,
      method: "POST",
      url: "https://example.test/rest/v1/dm_messages",
      bodyText: JSON.stringify({
        code: "42501",
        message: 'new row violates row-level security policy for table "dm_messages"',
      }),
    });

    expect(diagnostic.kind).toBe("RLS_VIOLATION");
    expect(diagnostic.table).toBe("dm_messages");
    expect(diagnostic.rule).toBe("RLS USING / WITH CHECK policy");
    expect(isDatabaseAccessFailure(diagnostic)).toBe(true);
  });
});
