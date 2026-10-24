/**
 * 022 / C2-03 — how a library download reaches the browser.
 *
 * The owner saw "This page has been blocked by Microsoft Edge" on /library. The
 * page had navigated its own tab to the raw signed storage URL, which served the
 * file inline. Two rules fix it, and this module enforces the second:
 *   1. the signed link is served as an attachment (digital-delivery.server.ts),
 *      so the browser saves the file and the library page stays where it is;
 *   2. the tap hands that link to the browser through a transient <a> in the SAME
 *      tab. Never an iframe, never window.open, never a navigation the page makes
 *      on its own (no auto-navigation on load).
 */

/** Only an https link is ever handed to the browser. */
export function isSignedDownloadUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Start a download from a user tap. Returns false, and clicks nothing, when the
 * link is not https. The caller shows a plain message and a retry in that case.
 */
export function startSignedDownload(url: string, doc: Document = document): boolean {
  if (!isSignedDownloadUrl(url)) return false;
  const link = doc.createElement("a");
  link.href = url;
  link.target = "_self";
  link.rel = "noopener noreferrer";
  link.style.display = "none";
  doc.body.appendChild(link);
  link.click();
  link.remove();
  return true;
}
