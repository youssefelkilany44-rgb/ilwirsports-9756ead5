import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { PublicSessionPhoto } from "@/lib/session-reviews.functions";
import { Button } from "@/components/ui/button";

function GalleryMedia({ photo, onRetry }: { photo: PublicSessionPhoto; onRetry: () => void }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  return <li className="min-w-0 overflow-hidden rounded-lg border border-border bg-card">
    <div className="relative aspect-video">
      {photo.is_video ? <video src={photo.url} controls playsInline preload="metadata" aria-label={photo.caption || "Session video"}
        onLoadedData={() => setState("ready")} onLoadedMetadata={() => setState("ready")} onError={() => setState("error")} className="h-full w-full object-contain" />
        : <img src={photo.url} alt={photo.caption || "Public session photograph"} loading="lazy" onLoad={() => setState("ready")} onError={() => setState("error")} className="h-full w-full object-cover" />}
      {state === "loading" ? <p role="status" className="absolute inset-x-0 top-0 bg-card p-2 text-sm text-mist">Loading media…</p> : null}
      {state === "error" ? <div role="alert" className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-card p-2 text-sm text-mist">
        Media could not load.<Button variant="outline" className="min-h-11" onClick={() => { setState("loading"); onRetry(); }}>Retry</Button>
      </div> : null}
    </div>
    {photo.caption ? <p dir="auto" className="break-words p-2 text-xs text-pearl">{photo.caption}</p> : null}
  </li>;
}
/** Album media is not evidence of individual review ownership. */
export function PublicSessionGallery({ photos, onRetry }: { photos: PublicSessionPhoto[]; onRetry?: () => void }) {
  const cache = useQueryClient();
  const retry = () => { if (onRetry) onRetry(); else void cache.invalidateQueries({ queryKey: ["session-public-gallery"] }); };
  if (!photos?.length) return null;
  return <section aria-label="Public session gallery" data-testid="recap-public-gallery" className="border-t border-border py-5">
    <h2 className="text-lg font-bold text-pearl">Matchday gallery</h2>
    <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {photos.map(photo => <GalleryMedia key={`${photo.id}:${photo.url}`} photo={photo} onRetry={retry} />)}
    </ul>
  </section>;
}
