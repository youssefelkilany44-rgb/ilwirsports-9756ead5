/**
 * R158 — Scroll & interaction lock sanitizer.
 *
 * Clears orphaned `overflow: hidden`, `pointer-events: none`, Radix
 * `data-scroll-locked`, and `body.modal-open` locks that can be left behind
 * when a modal, sheet, or CompletionScene unmounts during route navigation.
 * Only clears when no live modal/dialog is open in the DOM.
 */
export function hasActiveModalOverlay(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(
    document.querySelector(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]',
    ),
  );
}

export function releaseOrphanedScrollLocks(): boolean {
  if (typeof document === "undefined") return false;
  if (hasActiveModalOverlay()) return false;

  let released = false;
  const body = document.body;
  const html = document.documentElement;

  if (body.style.overflow === "hidden") {
    body.style.overflow = "";
    released = true;
  }
  if (html.style.overflow === "hidden") {
    html.style.overflow = "";
    released = true;
  }
  if (body.style.pointerEvents === "none") {
    body.style.pointerEvents = "";
    released = true;
  }
  if (body.hasAttribute("data-scroll-locked")) {
    body.removeAttribute("data-scroll-locked");
    released = true;
  }
  if (body.classList.contains("modal-open")) {
    body.classList.remove("modal-open");
    delete body.dataset.modalOpenCount;
    released = true;
  }

  return released;
}
