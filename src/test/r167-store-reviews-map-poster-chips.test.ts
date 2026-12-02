import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getProductReviewCopy } from "@/lib/store/review-copy";
import { buildDeterministicShareCaption } from "@/lib/player-share.functions";
import {
  buildPrayerSpaceOverpassQuery,
  classifyPrayerSpaceKind,
  normaliseNearbyMosques,
} from "@/lib/nearest-mosque.functions";

const ROOT = resolve(__dirname, "../..");

describe("R167 — Store Reviews, Map Overhaul, Poster 0-AI & Session Chips", () => {
  it("resolves product-kind-aware review copy without kit copy on PDFs or boosts", () => {
    const pdfCopy = getProductReviewCopy({
      product_kind: "digital_download",
      delivery_method: "digital_download",
      title: "25 Qur'anic Duas for Kids — Easy to Master (Free PDF)",
    });
    expect(pdfCopy.rateCta).toBe("Rate this resource");
    expect(pdfCopy.emptyCopy).not.toMatch(/trained in it|kit/i);

    const boostCopy = getProductReviewCopy({
      product_kind: "power_up",
      delivery_method: "instant_power_up",
      title: "Ascend 2x XP (7 Days)",
    });
    expect(boostCopy.rateCta).toBe("Rate this boost");

    const kitCopy = getProductReviewCopy({
      product_kind: "physical",
      title: "ILWIR Obsidian Energy Match Jersey",
    });
    expect(kitCopy.rateCta).toBe("Rate this kit");

    const itemCopy = getProductReviewCopy({
      product_kind: "physical",
      title: "ILWIR Insulated Bottle",
    });
    expect(itemCopy.rateCta).toBe("Rate this item");
  });

  it("generates 0-AI-credit deterministic share captions across all moods", () => {
    const moods = ["joined", "squad_needed", "last_spots", "live", "mvp_completed"] as const;
    for (const mood of moods) {
      const line = buildDeterministicShareCaption({
        sessionId: "11111111-1111-1111-1111-111111111111",
        mood,
        sport: "Futsal",
        spotsLeft: 2,
      });
      expect(line.length).toBeGreaterThan(5);
    }
    const sheetSrc = readFileSync(
      resolve(ROOT, "src/components/sessions/PlayerShareSheet.tsx"),
      "utf8",
    );
    expect(sheetSrc).not.toContain('queryKey: ["player-share-caption"');
  });

  it("queries Malaysian suraus, musallas & mall prayer rooms and classifies kind accurately", () => {
    const q = buildPrayerSpaceOverpassQuery(3000, 3.139, 101.6869);
    expect(q).toContain('place_of_worship"="musalla"');
    expect(q).toContain('amenity"="prayer_room"');
    expect(q).toContain("surau");

    expect(classifyPrayerSpaceKind("Surau Al-Hidayah", {})).toBe("surau");
    expect(classifyPrayerSpaceKind("Mid Valley Prayer Room", { amenity: "prayer_room" })).toBe("surau");
    expect(classifyPrayerSpaceKind("Masjid Negara", { building: "mosque" })).toBe("mosque");

    const list = normaliseNearbyMosques(
      [
        {
          type: "node",
          id: 1,
          lat: 3.1395,
          lon: 101.687,
          tags: { name: "Surau Pavilion", amenity: "prayer_room", level: "3", indoor: "yes" },
        },
        {
          type: "node",
          id: 2,
          lat: 3.14,
          lon: 101.688,
          tags: { amenity: "prayer_room" }, // unnamed — must be omitted
        },
      ],
      3.139,
      101.6869,
      10,
    );
    expect(list).toHaveLength(1);
    expect(list[0].kind).toBe("surau");
    expect(list[0].level).toBe("3");
    expect(list[0].indoor).toBe(true);
  });

  it("isolates PremiumSessionMap overlays and wires MapLibre load, route coords & style persistence", () => {
    const mapSrc = readFileSync(
      resolve(ROOT, "src/components/sessions/PremiumSessionMap.tsx"),
      "utf8",
    );
    expect(mapSrc).toContain("psm-shell relative isolate z-0");
    expect(mapSrc).not.toContain("z-[800]");
    expect(mapSrc).not.toContain("z-[850]");
    expect(mapSrc).toContain('onLoad={() => setTileStatus("ready")}');
    expect(mapSrc).toContain("setRoute({ distanceM: res.distanceM, durationS: res.durationS, coords: res.coords })");

    const luxSrc = readFileSync(
      resolve(ROOT, "src/components/map/IlwirLuxuryMap.tsx"),
      "utf8",
    );
    expect(luxSrc).toContain('mapInstance.on("style.load"');
    expect(luxSrc).toContain("onLoadRef.current?.()");

    const rlsSql = readFileSync(
      resolve(ROOT, "supabase/migrations/20261202051000_r167b_drop_legacy_reviews_read_policy_v1.sql"),
      "utf8",
    );
    expect(rlsSql).toContain('DROP POLICY IF EXISTS "reviews read" ON public.reviews');
  });

  it("fixes SplitHalvesPriceChips spacing and documents Pay as you play in SessionBadgeLegend", () => {
    const chipsSrc = readFileSync(
      resolve(ROOT, "src/components/sessions/SplitHalvesPriceChips.tsx"),
      "utf8",
    );
    expect(chipsSrc).toContain('"mt-2.5 px-3 py-2"');

    const legendSrc = readFileSync(
      resolve(ROOT, "src/components/sessions/SessionBadgeLegend.tsx"),
      "utf8",
    );
    expect(legendSrc).toContain("Pay as you play");
    expect(legendSrc).toContain("Indoor / Outdoor");
  });

  it("ships safe forward-only R167 SQL migration for review XP, realtime & crons", () => {
    const sql = readFileSync(
      resolve(
        ROOT,
        "supabase/migrations/20261202050000_r167_product_reviews_xp_realtime_and_crons_v1.sql",
      ),
      "utf8",
    );
    expect(sql).toContain("SET lock_timeout = '8s'");
    expect(sql).not.toMatch(/\bTRUNCATE\s+(?:TABLE\s+)?/i);
    expect(sql).toContain("xp_on_product_review_created");
    expect(sql).toContain("'review_submitted'::public.xp_reason");
    expect(sql).toContain("ALTER PUBLICATION supabase_realtime ADD TABLE public.reviews");
    expect(sql).toContain("https://ilwirsports.app/api/public/hooks/sweep-pending-orders");
    expect(sql).toContain("https://ilwirsports.app/api/public/hooks/wishlist-alerts");
    expect(sql).toContain("https://ilwirsports.app/api/public/hooks/product-review-reminders");

    // R167d security hardening & schema fixes
    const r167dSql = readFileSync(
      resolve(
        ROOT,
        "supabase/migrations/20261202060000_r167d_reviews_security_hardening_and_order_timestamps_v1.sql",
      ),
      "utf8",
    );
    expect(r167dSql).toContain("REVOKE ALL ON public.reviews FROM PUBLIC, anon, authenticated");
    expect(r167dSql).toContain("store_review_change_hints_v1");
    expect(r167dSql).toContain("ADD COLUMN IF NOT EXISTS packed_at timestamptz");
    expect(r167dSql).toContain("ADD COLUMN IF NOT EXISTS shipped_at timestamptz");
    expect(r167dSql).toContain("ADD COLUMN IF NOT EXISTS delivered_at timestamptz");

    const storeReviewsSrc = readFileSync(resolve(ROOT, "src/lib/store-reviews.functions.ts"), "utf8");
    expect(storeReviewsSrc).not.toContain("profiles:user_id");
    const rootSrc = readFileSync(resolve(ROOT, "src/routes/__root.tsx"), "utf8");
    expect(rootSrc).toContain("}, [resolvedPixelId]);");
  });
});
