/**
 * useKeyboardInset — sets a global CSS variable `--kb-inset` on <html>
 * reflecting the on-screen keyboard height in CSS pixels.
 *
 * Uses visualViewport to detect the keyboard reliably on iOS/Android web.
 * One listener mounted globally; consumers just read var(--kb-inset).
 */
import { useEffect } from "react";

export function useKeyboardInset() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const vv = window.visualViewport;
    const root = document.documentElement;
    root.style.setProperty("--kb-inset", "0px");
    if (!vv) return;

    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const inset = Math.max(
          0,
          window.innerHeight - vv.height - vv.offsetTop,
        );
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
      root.style.setProperty("--kb-inset", "0px");
      delete root.dataset.kbOpen;
    };
  }, []);
}
