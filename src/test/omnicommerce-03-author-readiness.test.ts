import { afterEach, describe, expect, it, vi } from "vitest";
import { buildReadinessReport } from "@/lib/admin-articles.functions";

const database = vi.hoisted(() => ({
  from: vi.fn(() => {
    throw new Error("Author readiness must not read or mutate the database");
  }),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: database,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({
  requireSupabaseAuth: {},
}));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: vi.fn(),
  recordAdminAuditWithResult: vi.fn(),
}));
vi.mock("@/lib/require-admin.server", () => ({ assertAdmin: vi.fn() }));
vi.mock("@tanstack/react-start", () => {
  const chain = {
    middleware: vi.fn(),
    inputValidator: vi.fn(),
    handler: vi.fn(),
  };
  chain.middleware.mockReturnValue(chain);
  chain.inputValidator.mockReturnValue(chain);
  chain.handler.mockImplementation((handler: unknown) => handler);
  return { createServerFn: () => chain };
});

afterEach(() => {
  expect(database.from).not.toHaveBeenCalled();
  vi.clearAllMocks();
});

describe("article readiness uses verified public author identities", () => {
  it.each([
    ["Yusuf Hatem", "/authors/yusuf-hatem", "Person"],
    ["Yusuf Kilany", "/authors/yusuf-hatem", "Person"],
    ["  Yusuf Kilany  ", "/authors/yusuf-hatem", "Person"],
    ["ILWIR Editorial", "/authors/ilwir-editorial", "Organization"],
  ])("recognizes %s without changing the stored byline", async (name, href, type) => {
    const input = Object.freeze({ author_name: name });
    const report = await buildReadinessReport(input);
    const profile = report.checks.find((check) => check.key === "author_profile");

    expect(profile).toMatchObject({
      ok: true,
      weight: 8,
      detail: `Linked to ${href} (${type} + ProfilePage)`,
    });
    expect(report.chain.find((node) => node.key === "author")).toMatchObject({
      label: name.trim(),
      ok: true,
    });
    expect(input.author_name).toBe(name);
  });

  it.each([undefined, null, "", "   "])(
    "does not grant verified editorial attribution to missing byline %s",
    async (name) => {
      const report = await buildReadinessReport({ author_name: name });

      expect(report.checks.find((check) => check.key === "author_profile")).toMatchObject({
        ok: false,
        detail: "No author set",
      });
      expect(report.checks.find((check) => check.key === "author_set")?.ok).toBe(false);
    },
  );

  it.each(["Independent Contributor", "Yusuf Patel", "ilwir-editorial"])(
    "preserves unverified byline %s without inventing a profile",
    async (name) => {
      const input = Object.freeze({ author_name: name });
      const report = await buildReadinessReport(input);

      expect(report.checks.find((check) => check.key === "author_profile")).toMatchObject({
        ok: false,
        detail: `Author "${name}" has no verified profile page`,
      });
      expect(report.chain.find((node) => node.key === "author")).toMatchObject({
        label: name,
        ok: false,
      });
      expect(input.author_name).toBe(name);
    },
  );
});
