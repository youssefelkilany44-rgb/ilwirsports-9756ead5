/**
 * useKeyboardInset — sets a global CSS variable `--kb-inset` on <html>
 * reflecting the on-screen keyboard height in CSS pixels.
 *
 * Uses visualViewport to detect the keyboard reliably on iOS/Android web.
 * Consumers just read var(--kb-inset).
 *
 * OWNERSHIP (029 T040)
 * --------------------
 * This hook is mounted in more than one place (`__root` and the gallery album
 * sheet). A per-mount effect that cleared `--kb-inset` on unmount therefore
 * zeroed a keyboard that was still open, because the last unmount always won —
 * even when another owner was still mounted. The listeners are now installed
 * once, reference-counted, and only the LAST unmount may clear the live value.
 *
 * The native bridge (`src/lib/native-bridge.ts`) writes the same variable from
 * Capacitor keyboard events, which are more accurate on iOS than
 * visualViewport. While it owns the value (`data-kb-owner="native"`) this hook
 * neither overwrites nor clears it, so the two sources cannot fight.
 */
import { useEffect } from "react";

/** Number of live mounts that want the listener installed. */
let mountCount = 0;
/** Teardown for the single shared listener set, or null when uninstalled. */
let teardown: (() => void) | null = null;

const OWNER_ATTR = "kbOwner";

function isNativeOwned(root: HTMLElement): boolean {
  return root.dataset[OWNER_ATTR] === "native";
}

function install(): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;

  if (!isNativeOwned(root)) {
    root.style.setProperty("--kb-inset", "0px");
  }
  if (!vv) return () => undefined;

  let raf = 0;
  const update = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      // Native events are authoritative while the bridge owns the value.
      if (isNativeOwned(root)) return;
      const inset = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      root.style.setProperty("--kb-inset", `${Math.round(inset)}px`);
      root.dataset.kbOpen = inset > 80 ? "true" : "false";
    });
  };
  update();
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
  return () => {
    cancelAnimationFrame(raf);
    vv.removeEventListener("resize", update);
    vv.removeEventListener("scroll", update);
  };
}

/**
 * Clear the variable only when nothing else owns it. Called exclusively by the
 * final unmount so a closing sheet cannot zero a keyboard another screen needs.
 */
function releaseIfLastOwner() {
  const root = document.documentElement;
  if (isNativeOwned(root)) return;
  root.style.setProperty("--kb-inset", "0px");
  delete root.dataset.kbOpen;
}

export function useKeyboardInset() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    mountCount += 1;
    if (mountCount === 1) teardown = install();

    return () => {
      mountCount = Math.max(0, mountCount - 1);
      if (mountCount > 0) return;
      teardown?.();
      teardown = null;
      releaseIfLastOwner();
    };
  }, []);
}

/** Test-only: reset module state between cases. */
export function __resetKeyboardInsetForTests() {
  mountCount = 0;
  teardown?.();
  teardown = null;
  if (typeof document !== "undefined") {
    delete document.documentElement.dataset[OWNER_ATTR];
  }
}
