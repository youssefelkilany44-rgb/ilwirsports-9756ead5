/**
 * useOnceAction — wrap an action so duplicate taps within a short window are
 * ignored, but the very first tap still fires synchronously (no delay).
 *
 * Use for create/join/upload/navigate handlers where rapid double-taps would
 * otherwise dispatch the same request twice (creating duplicate sessions,
 * sending the same join, etc).
 *
 *   const open = useOnceAction(() => navigate({ to: ... }), 800);
 *   <button onClick={open} />
 *
 * The first call runs immediately. Subsequent calls within `cooldownMs` are
 * dropped. The lock auto-releases after the cooldown so the same button can
 * be pressed again later in the same session.
 */
import * as React from "react";

export function useOnceAction<TArgs extends unknown[]>(
  fn: (...args: TArgs) => void | Promise<unknown>,
  cooldownMs = 800,
) {
  const lockedUntil = React.useRef(0);
  const fnRef = React.useRef(fn);
  React.useEffect(() => {
    fnRef.current = fn;
  }, [fn]);

  return React.useCallback(
    (...args: TArgs) => {
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      if (now < lockedUntil.current) return;
      lockedUntil.current = now + cooldownMs;
      try {
        const result = fnRef.current(...args);
        // For async handlers, release the lock as soon as the promise settles
        // so the user can retry on real failure without waiting the full
        // cooldown (but never before the cooldown, to absorb double-taps).
        if (result && typeof (result as Promise<unknown>).then === "function") {
          void (result as Promise<unknown>).finally(() => {
            const t =
              typeof performance !== "undefined"
                ? performance.now()
                : Date.now();
            if (t > lockedUntil.current) lockedUntil.current = 0;
          });
        }
      } catch {
        lockedUntil.current = 0;
        throw new Error("useOnceAction handler threw");
      }
    },
    [cooldownMs],
  );
}
