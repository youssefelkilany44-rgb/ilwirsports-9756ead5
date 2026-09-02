/**
 * /wishlist/manage rendered `error.message` straight into the page, so a visit
 * without a token showed the customer a raw zod issue array. Reproduced on the
 * deployed build before the fix.
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { wishlistLinkErrorMessage } from "@/lib/wishlist-link-error";

// The exact schema the route uses, so the fixture is the real error object and
// not a hand-written approximation of one.
const searchSchema = z.object({ token: z.string().min(20).max(80) });

function realZodError(input: Record<string, unknown>) {
  try {
    searchSchema.parse(input);
    throw new Error("schema unexpectedly accepted the input");
  } catch (err) {
    return err;
  }
}

describe("wishlistLinkErrorMessage", () => {
  it("control: the fixture really is a serialized zod issue array", () => {
    const err = realZodError({});
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message.trim().startsWith("[")).toBe(true);
    expect((err as Error).message).toContain("invalid_type");
  });

  it("never surfaces the zod payload for a missing token", () => {
    const msg = wishlistLinkErrorMessage(realZodError({}));
    expect(msg).not.toContain("invalid_type");
    expect(msg).not.toContain("[");
    expect(msg).not.toContain("{");
    expect(msg).toContain("access token");
  });

  it("never surfaces the zod payload for a too-short token", () => {
    const msg = wishlistLinkErrorMessage(realZodError({ token: "short" }));
    expect(msg).not.toContain("too_small");
    expect(msg).not.toContain("[");
    expect(msg).toContain("access token");
  });

  it("does not echo an arbitrary loader error", () => {
    const msg = wishlistLinkErrorMessage(new Error('relation "wishlists" does not exist'));
    expect(msg).not.toContain("relation");
    expect(msg).not.toContain("wishlists");
  });

  it("handles a non-Error throw without echoing it", () => {
    const msg = wishlistLinkErrorMessage({ secret: "value" });
    expect(msg).not.toContain("secret");
    expect(msg.length).toBeGreaterThan(20);
  });
});
