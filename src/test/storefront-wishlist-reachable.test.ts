/**
 * The saved-items page must be REACHABLE, and its entry control must work.
 *
 * THE BUG
 *
 * The storefront header rendered the wishlist control as a bare <button> with
 * NO onClick — sitting directly between a working "My orders" link and a working
 * cart link. Meanwhile `/wishlist` existed
 * (src/routes/_authenticated/wishlist.tsx) but had NO inbound link anywhere in
 * the app, so the page could only be reached by typing the URL.
 *
 * A control whose label promises an action and does nothing is a defect, not a
 * placeholder — it is the same class of failure as a filter chip that can never
 * match. This file pins the fix.
 *
 * HONEST LIMITATION: this is a STATIC assertion (it reads the source), because
 * the alternative is rendering the whole storefront tree in jsdom to click one
 * link. It fails if the link is removed or reverted to a handler-less button,
 * which is the regression that matters. It does NOT prove the click navigates —
 * that needs a browser, and it is recorded as untested rather than implied.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STOREFRONT = "src/components/store/Storefront.tsx";
const WISHLIST_ROUTE = "src/routes/_authenticated/wishlist.tsx";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("wishlist reachability", () => {
  it("the route exists", () => {
    expect(() => read(WISHLIST_ROUTE)).not.toThrow();
  });

  it("the storefront header LINKS to it", () => {
    // Before the fix the only mention of the wishlist in the header was an
    // aria-label on a button that did nothing.
    expect(read(STOREFRONT)).toContain("<StoreHeaderShortcuts");
    expect(read("src/components/store/StoreHeaderShortcuts.tsx")).toMatch(/to="\/wishlist"/);
  });

  it("no longer renders a wishlist control with no handler", () => {
    const src = read(STOREFRONT);
    // A <button> that carries a wishlist aria-label must not exist without an
    // onClick. Search the element and require a handler if it is a button.
    const buttonWithWishlistLabel = /<button[^>]*aria-label=\{[^}]*openWishlist[^}]*\}[^>]*>/.exec(src);
    if (buttonWithWishlistLabel) {
      expect(buttonWithWishlistLabel[0]).toMatch(/onClick/);
    }
  });
});
