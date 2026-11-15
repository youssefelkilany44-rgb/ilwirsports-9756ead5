import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PublicSessionPhoto } from "@/lib/session-reviews.functions";
import { Button } from "@/components/ui/button";

function GalleryMedia({
  photo,
  onRetry,
  eager = false,
}: {
  photo: PublicSessionPhoto;
  onRetry: () => void;
  eager?: boolean;
}) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  return (
    <li className="min-w-0 overflow-hidden rounded-2xl border border-emerald-500/20 bg-onyx/80 shadow-lg shadow-black/15">
      <div className="relative aspect-video">
        {photo.is_video ? (
          <video
            src={photo.url}
            controls
            playsInline
            preload="metadata"
            aria-label={photo.caption || "Session video"}
            onLoadedData={() => setState("ready")}
            onLoadedMetadata={() => setState("ready")}
            onError={() => setState("error")}
            className="h-full w-full object-contain"
          />
        ) : (
          <img
            src={photo.url}
            alt={photo.caption || "Public session photograph"}
            loading={eager ? "eager" : "lazy"}
            onLoad={() => setState("ready")}
            onError={() => setState("error")}
            className="h-full w-full object-cover"
          />
        )}
        {state === "loading" ? (
          <p role="status" className="absolute inset-x-0 top-0 bg-card p-2 text-sm text-mist">
            Loading media…
          </p>
        ) : null}
        {state === "error" ? (
          <div
            role="alert"
            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card p-2 text-sm text-mist"
          >
            Media could not load.
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => {
                setState("loading");
                onRetry();
              }}
            >
              Retry
            </Button>
          </div>
        ) : null}
      </div>
      {photo.caption ? (
        <p dir="auto" className="break-words p-2 text-xs text-pearl">
          {photo.caption}
        </p>
      ) : null}
    </li>
  );
}
/** Album media is not evidence of individual review ownership. */
export function PublicSessionGallery({
  photos,
  onRetry,
}: {
  photos: PublicSessionPhoto[];
  onRetry?: () => void;
}) {
  const cache = useQueryClient();
  const retry = () => {
    if (onRetry) onRetry();
    else void cache.invalidateQueries({ queryKey: ["session-public-gallery"] });
  };
  if (!photos?.length) return null;
  return (
    <section
      aria-label="Public session gallery"
      data-testid="recap-public-gallery"
      className="overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-950/25 via-card/95 to-card p-4 shadow-xl shadow-black/20 sm:p-6"
    >
      <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-emerald-glow">
        Matchday media
      </p>
      <h2 className="mt-1 font-display text-xl font-bold text-pearl">Matchday gallery</h2>
      <p className="mt-1 text-xs leading-5 text-mist">
        Public session photos and videos are shared as matchday media, not attributed to individual
        reviews.
      </p>
      <ul
        className={`mt-4 grid gap-4 ${photos.length === 1 ? "mx-auto max-w-2xl grid-cols-1" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"}`}
      >
        {photos.map((photo, index) => (
          <GalleryMedia
            key={`${photo.id}:${photo.url}`}
            photo={photo}
            onRetry={retry}
            eager={index === 0}
          />
        ))}
      </ul>
    </section>
  );
}
