import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReadinessReport } from "@/lib/admin-articles.functions";
import { AUTHOR_READINESS_DEADLINE_MS } from "@/lib/article-author-readiness.server";
import type { PublicAuthorProfile } from "@/lib/article-author-profile";

const database = vi.hoisted(() => ({
  from: vi.fn(() => {
    throw new Error("Readiness must not mutate article data or use private profile rows");
  }),
}));
const authors = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock("@/lib/article-author-profile.server", () => ({ readPublicAuthorProfile: authors.read }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: database }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/admin-audit.server", () => ({
  recordAdminAudit: vi.fn(),
  recordAdminAuditWithResult: vi.fn(),
}));
vi.mock("@/lib/require-admin.server", () => ({ assertAdmin: vi.fn() }));
vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: vi.fn(), inputValidator: vi.fn(), handler: vi.fn() };
  chain.middleware.mockReturnValue(chain);
  chain.inputValidator.mockReturnValue(chain);
  chain.handler.mockImplementation((handler: unknown) => handler);
  return { createServerFn: () => chain };
});

const founder: PublicAuthorProfile = {
  slug: "yusuf-hatem",
  kind: "person",
  revision: 3,
  name: "Yusuf Hatem",
  aliases: ["Yusuf Hatem", "Yusuf Kilany"],
  bio: "Approved fixture biography.",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitUrl: "/authors/yusuf-hatem-avatar.jpg",
};
const editorial: PublicAuthorProfile = {
  ...founder,
  slug: "ilwir-editorial",
  kind: "organization",
  name: "ILWIR Editorial",
  aliases: ["ILWIR Editorial"],
  portraitUrl: null,
};
beforeEach(() => {
  vi.clearAllMocks();
  authors.read
    .mockReset()
    .mockImplementation(async ({ byline }: { byline: string }) =>
      founder.aliases.includes(byline)
        ? founder
        : editorial.aliases.includes(byline)
          ? editorial
          : null,
    );
});
afterEach(() => {
  expect(database.from).not.toHaveBeenCalled();
  vi.useRealTimers();
  vi.restoreAllMocks();
});
const authorCheck = (report: Awaited<ReturnType<typeof buildReadinessReport>>) =>
  report.checks.find((check) => check.key === "author_profile");

describe("article readiness uses the currently approved author revision", () => {
  it.each([
    ["Yusuf Hatem", "/authors/yusuf-hatem", "Person"],
    ["Yusuf Kilany", "/authors/yusuf-hatem", "Person"],
    ["  Yusuf Kilany  ", "/authors/yusuf-hatem", "Person"],
    ["ILWIR Editorial", "/authors/ilwir-editorial", "Organization"],
  ])("recognizes approved %s without changing the stored byline", async (name, href, kind) => {
    const input = Object.freeze({ author_name: name });
    const report = await buildReadinessReport(input);
    expect(authorCheck(report)).toMatchObject({
      ok: true,
      weight: 8,
      detail: `Linked to ${href} (${kind} + ProfilePage; approved revision 3)`,
    });
    expect(authors.read).toHaveBeenCalledExactlyOnceWith({ byline: name.trim() });
    expect(report.chain.find((node) => node.key === "author")).toMatchObject({
      label: name.trim(),
      ok: true,
    });
    expect(input.author_name).toBe(name);
  });

  it.each([undefined, null, "", "   "])(
    "does not look up or invent a missing byline %s",
    async (name) => {
      const report = await buildReadinessReport({ author_name: name });
      expect(authorCheck(report)).toMatchObject({ ok: false, detail: "No author set" });
      expect(report.checks.find((check) => check.key === "author_set")?.ok).toBe(false);
      expect(authors.read).not.toHaveBeenCalled();
    },
  );

  it.each(["Independent Contributor", "Yusuf Patel", "ilwir-editorial"])(
    "preserves unapproved byline %s without inventing a profile",
    async (name) => {
      const input = Object.freeze({ author_name: name });
      const report = await buildReadinessReport(input);
      expect(authorCheck(report)).toMatchObject({
        ok: false,
        detail: `Author "${name}" has no approved public profile page`,
      });
      expect(report.chain.find((node) => node.key === "author")).toMatchObject({
        label: name,
        ok: false,
      });
      expect(input.author_name).toBe(name);
    },
  );

  it.each(["Approved Contributor", "Historical Contributor"])(
    "recognizes an independent approved alias %s from its actual published revision",
    async (name) => {
      const profile = {
        ...founder,
        slug: "approved-contributor",
        name: "Approved Contributor",
        revision: 7,
        aliases: ["Approved Contributor", "Historical Contributor"],
        portraitUrl: null,
      };
      authors.read.mockResolvedValue(profile);
      const input = Object.freeze({ author_name: name });
      const report = await buildReadinessReport(input);
      expect(authorCheck(report)).toMatchObject({
        ok: true,
        detail:
          "Linked to /authors/approved-contributor (Person + ProfilePage; approved revision 7)",
      });
      expect(input.author_name).toBe(name);
    },
  );

  it.each(["Yusuf Hatem", "Yusuf Kilany", "ILWIR Editorial"])(
    "does not resurrect canonical %s when the public reader knows it is absent",
    async (name) => {
      authors.read.mockResolvedValue(null);
      const report = await buildReadinessReport({ author_name: name });
      expect(authorCheck(report)?.ok).toBe(false);
      expect(authorCheck(report)?.detail).toContain("no approved public profile");
      expect(report.chain.find((node) => node.key === "author")?.ok).toBe(false);
    },
  );

  it("reports unavailable storage without approving a legacy canonical name", async () => {
    authors.read.mockRejectedValue(new Error("author_profile_storage_unavailable"));
    const report = await buildReadinessReport({ author_name: "Yusuf Hatem" });
    expect(authorCheck(report)).toMatchObject({ ok: false });
    expect(authorCheck(report)?.detail).toContain("unavailable");
  });

  it("rejects a public projection whose exact aliases do not include this byline", async () => {
    authors.read.mockResolvedValue(editorial);
    const report = await buildReadinessReport({ author_name: "Yusuf Hatem" });
    expect(authorCheck(report)?.ok).toBe(false);
  });

  it("bounds a stalled profile read and never applies its later approved response", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let finish!: (value: PublicAuthorProfile) => void;
    authors.read.mockReturnValue(
      new Promise<PublicAuthorProfile>((resolve) => {
        finish = resolve;
      }),
    );
    const pending = buildReadinessReport({ author_name: "Yusuf Hatem" });
    await vi.advanceTimersByTimeAsync(0);
    expect(authors.read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AUTHOR_READINESS_DEADLINE_MS);
    const report = await pending;
    expect(authorCheck(report)?.ok).toBe(false);
    expect(authorCheck(report)?.detail).toContain("unavailable");
    finish(founder);
    await Promise.resolve();
    expect(authorCheck(report)?.ok).toBe(false);
  });
});
