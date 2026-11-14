// Spec036 R93: server and first browser paint must be byte-for-byte compatible.
// Browser locale, storage, saved filters and geolocation are applied AFTER hydration.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_REGION, resolveRegion } from "@/lib/location";

const root = join(__dirname, "..", "..");
const provider = readFileSync(join(root, "src/lib/region-context.tsx"), "utf8");
const sessions = readFileSync(join(root, "src/routes/_tabs.sessions.tsx"), "utf8");

describe("R93 /sessions SSR locale and persisted filter hydration", () => {
  it("initial region is identical on SSR and en-US/en-MY first client paint", () => {
    expect(provider).toContain("useState<Region>(DEFAULT_REGION)");
    expect(provider).not.toContain("useState<Region>(() =>\n    resolveRegion(");
    expect(DEFAULT_REGION.country).toBe("MY");
    // The existing post-hydration resolution must stay active.
    expect(provider).toContain("const next = resolveRegion({");
    expect(provider).toContain("setRegionState((prev) =>");
  });

  it("manual region badge and prompts do not read browser storage on first render", () => {
    expect(provider).toContain("useState<boolean>(false)");
    expect(provider).toContain("setLocalManual(readJson<boolean>(MANUAL_KEY, false))");
    expect(provider).toContain("setDismissed(!!localStorage.getItem(DISMISS_KEY))");
    expect(provider).toContain("setSuggestDismissed(readJson<Record<string, number>>(SUGGEST_DISMISS_KEY, {}))");
    expect(provider).toContain("if (!hydrated || sessionHidden) return null;");
    expect(provider).toContain("const needsConfirmation =\n    hydrated &&");
    expect(provider).not.toContain("useState<boolean>(() =>\n    readJson<boolean>(MANUAL_KEY");
  });

  it("saved sessions filters are restored only after the first paint", () => {
    const first = sessions.slice(sessions.indexOf("const initial = useMemo(() => {"),
      sessions.indexOf("const geo = useGeoStore();"));
    expect(first).toContain("const persisted = DEFAULT_PERSISTED");
    expect(first).not.toContain("loadPersistedSessionsState()");
    const restore = sessions.slice(sessions.indexOf("const [filtersHydrated"),sessions.indexOf("const debouncedQuery"));
    expect(restore).toContain("const persisted = loadPersistedSessionsState()");
    expect(sessions).toContain("if (!filtersHydrated) return;");
    expect(sessions).toContain("[filtersHydrated, filters, fee, when, query]");
  });

  it("location resolver still honors preferences and locale once invoked after hydration", () => {
    expect(resolveRegion({userPreferredCountry:"MY",userPreferredCity:"Kuala Lumpur"}).country).toBe("MY");
  });
});
