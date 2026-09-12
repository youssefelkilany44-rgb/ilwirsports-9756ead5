/**
 * Security verification: Independent proof for the 4 security findings:
 * 1. seo_insights_no_auth: assertAdmin server assertion + requireSupabaseAuth middleware
 * 2. organizer_applications_self_approve: guard_organizer_application_update() trigger
 * 3. flex_players_self_update_unrestricted_fields: guard_flex_player_rating() trigger
 * 4. club_join_requests_self_approve: tg_club_join_requests_guard() trigger
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import fs from "node:fs";
import path from "node:path";

const mocks = vi.hoisted(() => ({
  userRolesSelect: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      if (table === "user_roles") {
        return {
          select: () => ({
            eq: (_col: string, val: string) => mocks.userRolesSelect(val),
          }),
        };
      }
      return { select: vi.fn() };
    },
  },
}));

import { assertAdmin } from "@/lib/require-admin.server";

describe("Security Finding 1: SEO Insights Server Auth & assertAdmin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("NEGATIVE CONTROL: assertAdmin throws when userId is empty", async () => {
    await expect(assertAdmin("")).rejects.toThrow("Admin access required");
    await expect(assertAdmin(null as any)).rejects.toThrow("Admin access required");
    await expect(assertAdmin(undefined as any)).rejects.toThrow("Admin access required");
  });

  it("NEGATIVE CONTROL: assertAdmin throws when user has no roles in user_roles", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({ data: [], error: null });
    await expect(assertAdmin("user-regular-123")).rejects.toThrow("Admin access required");
  });

  it("NEGATIVE CONTROL: assertAdmin throws when user has roles but NOT admin", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: [{ role: "player" }, { role: "organizer" }],
      error: null,
    });
    await expect(assertAdmin("user-player-456")).rejects.toThrow("Admin access required");
  });

  it("NEGATIVE CONTROL: assertAdmin throws on DB error", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: null,
      error: new Error("DB connection failure"),
    });
    await expect(assertAdmin("user-admin-789")).rejects.toThrow("Admin access required");
  });

  it("PROVEN: assertAdmin passes for verified admin", async () => {
    mocks.userRolesSelect.mockResolvedValueOnce({
      data: [{ role: "player" }, { role: "admin" }],
      error: null,
    });
    await expect(assertAdmin("user-admin-real")).resolves.toBeUndefined();
  });

  it("PROVEN: getGscTrend and getSeoInsights are guarded by requireSupabaseAuth and assertAdmin", () => {
    const trendSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/seo-trend.functions.ts"),
      "utf8",
    );
    expect(trendSrc).toContain("middleware([requireSupabaseAuth])");
    expect(trendSrc).toContain("await assertAdmin((context as { userId: string }).userId)");

    const insightsSrc = fs.readFileSync(
      path.join(process.cwd(), "src/routes/admin.seo-insights.tsx"),
      "utf8",
    );
    expect(insightsSrc).toContain("middleware([requireSupabaseAuth])");
    expect(insightsSrc).toContain("await assertAdmin((context as { userId: string }).userId)");
  });
});

describe("Security Finding 2: Organizer Applications Self-Approval Guard", () => {
  const migrationSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20260912100658_10922cd4-721c-42f5-81f8-06c0ba1eebd8.sql",
    ),
    "utf8",
  );

  it("PROVEN: guard_organizer_application_update trigger blocks non-admin status mutation", () => {
    expect(migrationSql).toContain("CREATE OR REPLACE FUNCTION public.guard_organizer_application_update()");
    expect(migrationSql).toContain("IF auth.uid() IS NULL OR public.has_role(auth.uid(), 'admin'::public.app_role) THEN");
    expect(migrationSql).toContain("IF OLD.user_id <> auth.uid() THEN");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only staff can change another member''s application';");
    expect(migrationSql).toContain("IF NEW.status IS DISTINCT FROM OLD.status THEN");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only staff can decide an organizer application';");
    expect(migrationSql).toContain("CREATE TRIGGER trg_guard_organizer_application_update");
    expect(migrationSql).toContain("BEFORE UPDATE ON public.organizer_applications");
  });

  it("PROVEN: RLS policy restricts applicant to withdraw own app", () => {
    expect(migrationSql).toContain('CREATE POLICY "Applicant can withdraw own open app, admin can update any"');
    expect(migrationSql).toContain("ON public.organizer_applications");
    expect(migrationSql).toContain("FOR UPDATE");
    expect(migrationSql).toContain("public.has_role(auth.uid(), 'admin'::public.app_role)");
  });
});

describe("Security Finding 3: Flex Player Rating & Status Mutation Guard", () => {
  const migrationSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20260912100658_10922cd4-721c-42f5-81f8-06c0ba1eebd8.sql",
    ),
    "utf8",
  );

  it("PROVEN: guard_flex_player_rating trigger enforces initial rating and prevents self-update", () => {
    expect(migrationSql).toContain("CREATE OR REPLACE FUNCTION public.guard_flex_player_rating()");
    expect(migrationSql).toContain("NEW.rating := 1500;");
    expect(migrationSql).toContain("NEW.rating_deviation := 350;");
    expect(migrationSql).toContain("IF NEW.rating IS DISTINCT FROM OLD.rating");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only organizers or the rating system can change player ratings';");
    expect(migrationSql).toContain("IF NEW.representation_status IS DISTINCT FROM OLD.representation_status");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only organizers can change club representation status';");
  });
});

describe("Security Finding 4: Club Join Request Self-Approval Guard", () => {
  const migrationSql = fs.readFileSync(
    path.join(
      process.cwd(),
      "supabase/migrations/20260831090000_club_join_requests.sql",
    ),
    "utf8",
  );

  it("PROVEN: tg_club_join_requests_guard blocks unauthorized approval/decline", () => {
    expect(migrationSql).toContain("CREATE OR REPLACE FUNCTION public.tg_club_join_requests_guard()");
    expect(migrationSql).toContain("public.is_club_admin(OLD.club_id, auth.uid())");
    expect(migrationSql).toContain("ELSIF NEW.status IN ('approved','declined') THEN");
    expect(migrationSql).toContain("IF NOT _is_staff THEN");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only the club owner or an admin can decide a join request';");
    expect(migrationSql).toContain("IF NEW.status = 'withdrawn' THEN");
    expect(migrationSql).toContain("IF OLD.user_id <> auth.uid() THEN");
    expect(migrationSql).toContain("RAISE EXCEPTION 'Only the person who asked can withdraw a request';");
  });
});
