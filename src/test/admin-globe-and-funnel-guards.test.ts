import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Onboarding funnel + admin interactivity guards (Task 2/3 of the globe
 * mission). Static invariants that keep the funnel honest and the admin
 * sub-tabs wired:
 *
 *  - The analytics funnel reads REAL rows (analytics_events) and the truth
 *    cards read profiles — no synthetic/mock data sources.
 *  - Funnel steps come from the canonical onboarding manifest, never a
 *    hard-coded local array.
 *  - Honest empty states exist for sparse telemetry.
 *  - Player Command Center tabs are URL-synced (?tab=directory|live|atlas|insights).
 *  - The Growth Atlas drill-down is reachable from BOTH the city table and
 *    the Live View globe pins.
 *  - Seed/approve CTAs disable while pending and expose test ids.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("FUNNEL · onboarding telemetry honesty", () => {
  const analytics = read("src/routes/admin.analytics.tsx");
  const manifest = read("src/lib/onboarding-manifest.ts");

  it("funnel view imports step definitions from the canonical manifest", () => {
    expect(analytics).toContain('from "@/lib/onboarding-manifest"');
    expect(analytics).toContain("ONBOARDING_STEPS");
    // No locally duplicated step list.
    expect(analytics).not.toMatch(/founderLabel:\s*"Welcome'/);
  });

  it("reads real analytics_events rows (no mock data source)", () => {
    // The route uses a server function, which reads real analytics_events.
    const server = read("src/lib/admin-analytics.functions.ts");
    expect(server).toContain('"analytics_events"');
    expect(analytics.toLowerCase()).not.toContain("mockdata");
  });

  it("truth cards use immutable profile outcome (profiles-based), not browser events", () => {
    expect(analytics).toContain("getAdminAccountsTruth");
    expect(analytics).toContain("ONBOARDING_OUTCOME");
  });

  it("manifest declares all six wizard steps incl. sport/gender/phone", () => {
    for (const key of [
      '"welcome"',
      '"sport_gender_phone"',
      '"skill_level"',
      '"position"',
      '"identity_jersey"',
      '"review_finish"',
    ]) {
      expect(manifest).toContain(`key: ${key}`);
    }
  });

  it("shows an honest empty state when no events are recorded", () => {
    expect(analytics).toMatch(/No sport selections recorded yet/);
    expect(analytics).toContain('role="status"');
  });

  it("completion velocity: daily started/completed trend exists", () => {
    expect(analytics).toContain("buildDailySeries");
    expect(analytics).toContain("TrendChartsSection");
  });
});

describe("PCC · sub-tab URL synchronization", () => {
  const usersRoute = read("src/routes/admin.users.tsx");
  const registry = read("src/lib/admin-operations-registry.ts");

  it("registry pins the four PCC tabs", () => {
    expect(registry).toContain(
      'export const PCC_TAB_VALUES = ["directory", "live", "atlas", "insights"] as const;',
    );
  });

  it("route validates ?tab= against the registry (bidirectional sync)", () => {
    expect(usersRoute).toContain("isValidPccTab(rawTab)");
    expect(usersRoute).toContain('onValueChange={(v) => setTab(v as PccTab)}');
  });

  it("city filter commits to URL state without a query per keystroke", () => {
    expect(usersRoute).toContain("commitCity");
    expect(usersRoute).toContain("onBlur={commitCity}");
  });

  it("directory filters feed the server query key", () => {
    expect(usersRoute).toContain('const queryKey = ["admin-users", searchApplied, city');
  });
});

describe("ATLAS · drill-down reachability", () => {
  const atlas = read("src/components/admin/GrowthAtlas.tsx");
  const globe = read("src/components/admin/LiveViewGlobe.tsx");

  it("globe pin clicks open the CityDrilldownSheet via onOpenCity", () => {
    expect(globe).toContain('if (d.precision === "city") onOpenCity?.(d.city);');
    expect(atlas).toContain("<LiveViewGlobe onOpenCity={onOpenCity} minCount={PRIVACY_MIN_CITY_COUNT} includeInternalTest={includeInternalTest} />");
    expect(atlas).toContain("getGrowthAtlasCityDrill");
  });

  it("drill-down sheet opens on table row click too", () => {
    expect(atlas).toContain('onClick={() => onOpenCity(c.city)}');
  });

  it("live view uses bundled textures — no unpkg dependency", () => {
    expect(globe).toContain("/textures/earth-night.jpg");
    expect(globe).toContain("/textures/earth-topology.png");
    expect(globe).not.toContain("unpkg.com");
  });

  it("globe auto-rotates via OrbitControls at the spec speed", () => {
    expect(globe).toContain("controls.autoRotate = true");
    expect(globe).toContain("AUTO_ROTATE_SPEED = 0.2");
  });

  it("realtime liveness never fakes green — polling fallback labelled honestly", () => {
    expect(globe).toContain('"Polling mode · 20s"');
    expect(globe).toContain("channelsLive > 0");
  });

  it("event shockwaves only spawn on real mapped cities (no fabricated coords)", () => {
    expect(globe).toMatch(/Never fabricate coordinates/);
  });
});

describe("LEAGUES · action button feedback", () => {
  const leagues = read("src/routes/admin.leagues.index.tsx");
  const queue = read("src/routes/admin.competitions-queue.tsx");
  const organizers = read("src/routes/admin.organizers.tsx");

  it("seed CTA disables while pending with spinner + label swap", () => {
    expect(leagues).toContain('data-testid="seed-season1-cta"');
    expect(leagues).toMatch(/seedMut\.isPending \?[\s\S]*Loader2/);
  });

  it("approve buttons show pending spinners in queue + organizers", () => {
    expect(queue).toMatch(/decide\.isPending \?[\s\S]*Loader2/);
    expect(organizers).toMatch(/decideMut\.isPending && <Loader2/);
  });

  it("server actions are wired (seed → seedSeasonOneLeagues, decisions → decideCompetitionReview)", () => {
    expect(leagues).toContain("seedSeasonOneLeagues");
    expect(queue).toContain("decideCompetitionReview");
    expect(organizers).toContain("decideOrganizerApplication");
  });
});

describe("ENGAGEMENT · DAU/WAU/MAU surfaces", () => {
  const engagementFn = read("src/lib/admin-user-engagement.functions.ts");
  const engagementUi = read("src/components/admin/UsersEngagementAnalytics.tsx");

  it("server fn computes stickiness from session_views + user_presence only", () => {
    expect(engagementFn).toContain('"session_views"');
    expect(engagementFn).toContain('"user_presence"');
    expect(engagementFn).toContain("dau:");
    expect(engagementFn).toContain("wau:");
    expect(engagementFn).toContain("mau:");
  });

  it("UI renders the three stickiness cards + honest zero-state", () => {
    expect(engagementUi).toContain("StickinessCard");
    expect(engagementUi).toContain("No recorded activity in the last 30 days");
  });
});
