import { useState } from "react";
import { DiamondIcon } from "@/components/ui/ilwir/DiamondIcon";
import { imgProps } from "@/lib/img";
import { publicMediaUrl } from "@/lib/store/product-media-resolver";
import type { GuestCartArtwork as Artwork } from "@/lib/store/guest-cart-artwork";

function ArtworkImage({ candidates }: { candidates: string[] }) {
  const [index, setIndex] = useState(0);
  return candidates[index] ? (
    <img
      src={candidates[index]}
      alt=""
      width={56}
      height={56}
      loading="lazy"
      decoding="async"
      className="h-14 w-14 object-contain"
      onError={() => setIndex((current) => current + 1)}
    />
  ) : (
    <DiamondIcon className="h-5 w-5 text-mist" />
  );
}

/** Decorative artwork; the adjacent cart text provides the product identity. */
export function GuestCartArtwork({ artwork }: { artwork?: Artwork }) {
  const candidates = [
    ...new Set(
      [artwork?.image, artwork?.fallbackImage].flatMap((value) => {
        const original = publicMediaUrl(value);
        if (!original) return [];
        const optimized = imgProps(original, { width: 112, height: 112, resize: "contain" }).src;
        return optimized && optimized !== original ? [optimized, original] : [original];
      }),
    ),
  ];
  return (
    <div
      aria-hidden="true"
      className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]"
    >
      <ArtworkImage key={candidates.join("|")} candidates={candidates} />
    </div>
  );
}
