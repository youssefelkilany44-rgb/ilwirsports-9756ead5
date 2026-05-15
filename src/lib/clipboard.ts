/**
 * Copy text to the clipboard with a robust fallback chain:
 *   1. navigator.clipboard.writeText (modern, requires HTTPS + permission)
 *   2. Hidden <textarea> + document.execCommand('copy') (legacy fallback)
 *   3. Returns false so the caller can prompt manual copy.
 */
export async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof window === "undefined") return false;

  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to execCommand
  }

  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.top = "-1000px";
    ta.style.left = "0";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    ta.remove();
    if (ok) return true;
  } catch {
    // ignore
  }

  return false;
}
