/**
 * Sessions filter persistence
 *
 * Keeps the user's filter selections (advanced filters from the bottom
 * sheet AND the inline sport/fee/when/query/map selections) across
 * navigations and full page refreshes.
 *
 * Strategy:
 *  - URL search params are the source of truth for SHAREABLE filters
 *    (sport / skill / gender / fee / when / query / visibility) so users
 *    can copy-paste a filtered view.
 *  - localStorage holds the FULL advanced filter object as a fallback so
 *    even soft state like sortMode, radius, distance unit/precision,
 *    barakah and liveOnly survives a refresh on the same device.
 *
 * The hook returns a hydrated initial value that callers seed `useState`
 * with, and a small `persist()` writer they call inside an effect when
 * filters change.
 */
import {
  DEFAULT_FILTERS,
  type SessionsFilterValues,
} from "@/components/sessions/SessionsFilterSheet";

const STORAGE_KEY = "ilwir:sessions-filters:v1";

export type PersistedSessionsState = {
  filters: SessionsFilterValues;
  fee: "any" | "free" | "paid";
  when: "any" | "today" | "tomorrow" | "week";
  query: string;
  city: string;
  showMap: boolean;
};

export const DEFAULT_PERSISTED: PersistedSessionsState = {
  filters: DEFAULT_FILTERS,
  fee: "any",
  when: "any",
  query: "",
  city: "",
  showMap: false,
};

export function loadPersistedSessionsState(): PersistedSessionsState {
  if (typeof window === "undefined") return DEFAULT_PERSISTED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_PERSISTED;
    const parsed = JSON.parse(raw) as Partial<PersistedSessionsState>;
    return {
      filters: { ...DEFAULT_FILTERS, ...(parsed.filters ?? {}) },
      fee: (parsed.fee as any) ?? "any",
      when: (parsed.when as any) ?? "any",
      query: typeof parsed.query === "string" ? parsed.query : "",
      city: typeof parsed.city === "string" ? parsed.city : "",
      showMap: !!parsed.showMap,
    };
  } catch {
    return DEFAULT_PERSISTED;
  }
}

export function savePersistedSessionsState(state: PersistedSessionsState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota / private mode — ignore */
  }
}
