/**
 * Regression: the gallery AlbumCard used to render as `<motion.button>` while
 * embedding `<AlbumManageMenu>` (whose trigger is itself a `<button>`),
 * producing the React hydration error:
 *
 *   "In HTML, <button> cannot be a descendant of <button>. This will cause
 *    a hydration error."
 *
 * This is a structural test — it parses src/routes/gallery.tsx and verifies
 * that the AlbumCard contract is preserved:
 *   1. AlbumCard's root is `<motion.div` (not `<motion.button`)
 *   2. it carries `role="button"`, `tabIndex={0}`, and an `onKeyDown`
 *      handler that fires on Enter and Space
 *   3. `<AlbumManageMenu` is rendered inside the AlbumCard subtree
 *   4. no `<motion.button` appears between AlbumCard's opening tag and
 *      `<AlbumManageMenu`
 *
 * Running this as text-level assertions keeps the test fast and avoids
 * mocking the dozens of dependencies the real route pulls in (Supabase,
 * router context, query client, motion, lucide, etc.).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const SRC = readFileSync(
  path.resolve(__dirname, "../routes/gallery.tsx"),
  "utf8",
);

function sliceAlbumCard(): string {
  const start = SRC.indexOf("function AlbumCard(");
  expect(start, "AlbumCard function not found").toBeGreaterThan(-1);
  // Stop at the next top-level `function ` declaration.
  const rest = SRC.slice(start + 1);
  const end = rest.indexOf("\nfunction ");
  return SRC.slice(start, start + 1 + (end === -1 ? rest.length : end));
}

describe("gallery AlbumCard structural regression", () => {
  const body = sliceAlbumCard();

  it("renders as <motion.div>, never <motion.button>", () => {
    expect(body).toContain("<motion.div");
    expect(body).not.toMatch(/<motion\.button\b/);
  });

  it("has the ARIA + keyboard contract for a button-like card", () => {
    expect(body).toMatch(/role="button"/);
    expect(body).toMatch(/tabIndex=\{0\}/);
    expect(body).toMatch(/onKeyDown=/);
    // Enter AND Space both trigger the click.
    expect(body).toMatch(/e\.key === "Enter"/);
    expect(body).toMatch(/e\.key === " "/);
    // Preserves focus visibility for keyboard users.
    expect(body).toMatch(/focus-visible:/);
  });

  it("still embeds <AlbumManageMenu> inside AlbumCard", () => {
    expect(body).toContain("<AlbumManageMenu");
  });

  it("never wraps <AlbumManageMenu> inside another <button> / <motion.button>", () => {
    // Take the subtree from AlbumCard's opening tag through the menu mount.
    const menuIdx = body.indexOf("<AlbumManageMenu");
    expect(menuIdx).toBeGreaterThan(-1);
    const subtree = body.slice(0, menuIdx);
    expect(subtree).not.toMatch(/<motion\.button\b/);
    // A plain `<button` ancestor would also produce the hydration error.
    // The single match we expect is the one inside AlbumManageMenu itself
    // (which lives outside this slice), so the slice must have zero.
    expect(subtree).not.toMatch(/<button[\s>]/);
  });
});
