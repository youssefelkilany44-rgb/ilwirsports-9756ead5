/**
 * useDirtyGuard — shared dirty-state helper for the Manage Session editor.
 *
 * Any editor section (Essentials, Schedule, Venue, Note, ...) computes its
 * own `dirty` boolean from a real diff against the persisted session. This
 * hook centralises the "attempt to close/back with unsaved changes" flow so
 * every section behaves identically: silent close when clean, confirm prompt
 * when dirty.
 *
 * Intentionally minimal — no autosave, no keystroke persistence, no
 * server calls. The section still owns its own Save mutation.
 */
import { useCallback } from "react";

export type DirtyGuardOptions = {
  dirty: boolean;
  message?: string;
};

/**
 * Returns a `guard(action)` wrapper. Call it wherever you'd otherwise
 * invoke the raw close/back handler:
 *
 *   const guard = useDirtyGuard({ dirty });
 *   <button onClick={() => guard(onBack)}>Back</button>
 *
 * When `dirty` is true, prompts via window.confirm. When false, runs the
 * action immediately. Uses window.confirm intentionally — the sheet already
 * owns focus, and a nested Radix dialog inside a Radix sheet causes focus-
 * trap fights that swallow the second dismiss.
 */
export function useDirtyGuard({ dirty, message }: DirtyGuardOptions) {
  return useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }
      if (typeof window === "undefined") {
        action();
        return;
      }
      const ok = window.confirm(
        message ??
          "You have unsaved changes. Discard them and continue?",
      );
      if (ok) action();
    },
    [dirty, message],
  );
}
