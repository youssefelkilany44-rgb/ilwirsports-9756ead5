/**
 * SB-05 — content-id scroll anchor for the Sessions tab.
 *
 * Pixel scroll restoration drifts when the virtual list re-measures or re-sorts. The anchor is
 * the session id of the row at the viewport top. It is stored in sessionStorage and resolved
 * against the fresh list on return. Pure helpers; storage is injected so tests need no DOM.
 */

export const SESSIONS_SCROLL_ANCHOR_KEY = "ilwir.sessions.scrollAnchor";

export interface ScrollAnchorRow {
  id: string;
  start: number;
}

interface AnchorStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Id of the last row whose top is at or above `offset`. Null for empty lists or negative offsets. */
export function captureScrollAnchorId(
  rows: readonly ScrollAnchorRow[],
  offset: number,
): string | null {
  if (rows.length === 0 || offset < 0) return null;
  let anchor: string | null = null;
  for (const row of rows) {
    if (row.start <= offset) anchor = row.id;
    else break;
  }
  return anchor ?? rows[0]!.id;
}

/** Index of the anchored id in the fresh list, or -1 when it has left the list. */
export function findScrollAnchorIndex(ids: readonly string[], anchorId: string | null): number {
  if (!anchorId) return -1;
  return ids.indexOf(anchorId);
}

function defaultStorage(): AnchorStorage | undefined {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

export function writeScrollAnchor(
  anchorId: string | null,
  storage: AnchorStorage | undefined = defaultStorage(),
): void {
  if (!storage) return;
  try {
    if (anchorId) storage.setItem(SESSIONS_SCROLL_ANCHOR_KEY, anchorId);
    else storage.removeItem(SESSIONS_SCROLL_ANCHOR_KEY);
  } catch {
    // Storage denied or full: restoration falls back to the router's pixel restore.
  }
}

export function readScrollAnchor(
  storage: AnchorStorage | undefined = defaultStorage(),
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(SESSIONS_SCROLL_ANCHOR_KEY);
  } catch {
    return null;
  }
}
