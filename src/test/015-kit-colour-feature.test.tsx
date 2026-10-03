/**
 * Spec 015 T063 / FR-F01 — sample flagged `kit_colour` feature.
 *
 * Proves SC-5 at the source level: the feature is settings + slots only (no
 * hooks, no migration, flag off by default) and the core lifecycle files are
 * untouched by this task (asserted by content, independent of `git` state).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import {
  isFeatureEnabled,
  resolveFeatureSettings,
} from "@/lib/sessions/feature-registry";
import { sessionFeatures } from "@/lib/sessions/features";
import {
  KitColourSettingsSchema,
  kitColourFeature,
} from "@/lib/sessions/features/kit-colour";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");

describe("T063 kit_colour is a flagged sample feature, off by default", () => {
  it("declares the kit_colour id, version 1, flag and no hooks", () => {
    expect(kitColourFeature.id).toBe("kit_colour");
    expect(kitColourFeature.version).toBe(1);
    expect(kitColourFeature.flag).toBe("kit_colour");
    expect(kitColourFeature.hooks).toBeUndefined();
  });

  it("is fail-closed: missing or false flag means off", () => {
    expect(isFeatureEnabled(kitColourFeature)).toBe(false);
    expect(isFeatureEnabled(kitColourFeature, {})).toBe(false);
    expect(isFeatureEnabled(kitColourFeature, { kit_colour: false })).toBe(false);
    expect(isFeatureEnabled(kitColourFeature, { kit_colour: true })).toBe(true);
  });

  it("exposes createStep + detail slots only, and they render", () => {
    expect(kitColourFeature.slots?.createStep).toBeDefined();
    expect(kitColourFeature.slots?.detail).toBeDefined();
    expect(kitColourFeature.slots?.hostConsole).toBeUndefined();

    const CreateStep = kitColourFeature.slots!.createStep!;
    const Detail = kitColourFeature.slots!.detail!;
    const { unmount } = render(<CreateStep />);
    expect(screen.getByTestId("kit-colour-create-step")).toBeDefined();
    unmount();
    render(<Detail />);
    expect(screen.getByTestId("kit-colour-detail")).toBeDefined();
  });
});

describe("T063 kit_colour settings resolve over defaults, never throw", () => {
  it("accepts an absent slice and resolves to inert defaults", () => {
    expect(kitColourFeature.defaults).toEqual({ home_colour: null, away_colour: null });
    expect(resolveFeatureSettings(undefined, kitColourFeature)).toEqual(
      kitColourFeature.defaults,
    );
    expect(KitColourSettingsSchema.safeParse({}).success).toBe(true);
  });

  it("merges a partial slice over defaults", () => {
    const merged = resolveFeatureSettings(
      { features: { kit_colour: { home_colour: "#0a7a3f" } } },
      kitColourFeature,
    );
    expect(merged).toEqual({ home_colour: "#0a7a3f", away_colour: null });
    expect(merged.invalid).toBeUndefined();
  });

  it("falls back to defaults plus {invalid:true} on a bad slice, never throws", () => {
    expect(
      resolveFeatureSettings(
        { features: { kit_colour: { home_colour: "red" } } },
        kitColourFeature,
      ),
    ).toEqual({ ...kitColourFeature.defaults, invalid: true });
    expect(
      resolveFeatureSettings({ features: { kit_colour: "red" } }, kitColourFeature),
    ).toEqual({ ...kitColourFeature.defaults, invalid: true });
  });
});

describe("T063 SC-5 manifest + lifecycle-untouched proof", () => {
  it("is registered last in the explicit manifest, after the two real features", () => {
    expect(sessionFeatures.map((f) => f.id)).toEqual([
      "sport_settings",
      "payments",
      "kit_colour",
    ]);
  });

  it("touches no core lifecycle file: none reference kit_colour", () => {
    for (const path of [
      "src/lib/sessions.functions.ts",
      "src/lib/attendance.functions.ts",
      "src/lib/session-wrapup.functions.ts",
    ]) {
      const body = read(path);
      expect(body).not.toContain("kit_colour");
      expect(body).not.toContain("kit-colour");
    }
  });
});
