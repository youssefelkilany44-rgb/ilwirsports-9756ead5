import { createServerFn } from "@tanstack/react-start";
import { GuestCartArtworkRequestSchema } from "./guest-cart-artwork";

/** PUBLIC: artwork is projected from released public catalogue views only. */
export const getGuestCartArtwork = createServerFn({ method: "GET" })
  .inputValidator((input: unknown) => GuestCartArtworkRequestSchema.parse(input))
  .handler(async ({ data }) => {
    const { readGuestCartArtwork } = await import("./guest-cart-artwork.server");
    return readGuestCartArtwork(data.variantIds);
  });
