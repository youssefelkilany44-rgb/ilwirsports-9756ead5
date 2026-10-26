// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PERSISTED,
  loadPersistedSessionsState,
  savePersistedSessionsState,
} from "@/lib/sessions-filter-persistence";

const STORAGE_KEY = "ilwir:sessions-filters:v1";

function stubStorage({
  value = null,
  getItem = () => value,
  setItem = vi.fn(),
}: {
  value?: string | null;
  getItem?: () => string | null;
  setItem?: (key: string, value: string) => void;
} = {}) {
  vi.stubGlobal("window", {
    localStorage: { getItem, setItem },
  });
  return { setItem };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sessions filter persistence", () => {
  it("uses defaults during SSR and when storage is missing or malformed", () => {
    vi.stubGlobal("window", undefined);
    expect(loadPersistedSessionsState()).toEqual(DEFAULT_PERSISTED);

    stubStorage();
    expect(loadPersistedSessionsState()).toEqual(DEFAULT_PERSISTED);

    stubStorage({ value: "{" });
    expect(loadPersistedSessionsState()).toEqual(DEFAULT_PERSISTED);
  });

  it("fails safely when localStorage cannot be read or written", () => {
    stubStorage({
      getItem: () => {
        throw new Error("storage unavailable");
      },
    });
    expect(loadPersistedSessionsState()).toEqual(DEFAULT_PERSISTED);

    stubStorage({
      setItem: () => {
        throw new Error("quota exceeded");
      },
    });
    expect(() => savePersistedSessionsState(DEFAULT_PERSISTED)).not.toThrow();
  });

  it("restores saved filters and shareable selections from the versioned key", () => {
    stubStorage({
      value: JSON.stringify({
        filters: { ...DEFAULT_PERSISTED.filters, skill: "advanced", radiusKm: 25 },
        fee: "paid",
        when: "tomorrow",
        query: "evening futsal",
        showMap: true,
      }),
    });

    expect(loadPersistedSessionsState()).toEqual({
      filters: { ...DEFAULT_PERSISTED.filters, skill: "advanced", radiusKm: 25 },
      fee: "paid",
      when: "tomorrow",
      query: "evening futsal",
      showMap: true,
    });
  });

  it("drops unknown top-level keys but currently preserves unknown filter keys", () => {
    stubStorage({
      value: JSON.stringify({
        unexpectedTopLevel: "drop me",
        filters: { ...DEFAULT_PERSISTED.filters, futureFilterFlag: true },
      }),
    });

    const restored = loadPersistedSessionsState();
    expect(restored).not.toHaveProperty("unexpectedTopLevel");
    expect(restored.filters).toHaveProperty("futureFilterFlag", true);
  });

  it("currently accepts invalid fee and when values without enum validation", () => {
    stubStorage({ value: JSON.stringify({ fee: "complimentary", when: "next-month" }) });

    const restored = loadPersistedSessionsState();
    expect(restored.fee).toBe("complimentary");
    expect(restored.when).toBe("next-month");
  });

  it("writes the full state as JSON under the versioned key", () => {
    const storage = stubStorage();

    savePersistedSessionsState(DEFAULT_PERSISTED);

    expect(storage.setItem).toHaveBeenCalledWith(STORAGE_KEY, JSON.stringify(DEFAULT_PERSISTED));
  });

  it("SOURCE PIN: the Sessions route applies valid URL filters before persisted fallbacks", async () => {
    const { readFile } = await import("node:fs/promises");
    const route = await readFile("src/routes/_tabs.sessions.tsx", "utf8");
    const start = route.indexOf("const initial = useMemo(() => {");
    const end = route.indexOf("const geo = useGeoStore();", start);
    const hydration = route.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    expect(hydration).toContain("const persisted = loadPersistedSessionsState()");
    expect(hydration.indexOf("search.fee")).toBeLessThan(hydration.indexOf("persisted.fee"));
    expect(hydration.indexOf("search.when")).toBeLessThan(hydration.indexOf("persisted.when"));
  });
});
