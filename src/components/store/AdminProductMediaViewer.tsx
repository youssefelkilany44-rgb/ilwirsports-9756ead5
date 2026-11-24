import { useState } from "react";
import { ImageOff, VideoOff } from "lucide-react";

export type AdminProductMediaViewerProps = {
  title: string;
  thumbnailUrl: string | null;
  videoUrl: string | null;
  posterUrl?: string | null;
};

/** The merchant viewer is read-only: playback is user-initiated, never list autoplay. */
export function AdminProductMediaViewer({
  title,
  thumbnailUrl,
  videoUrl,
  posterUrl,
}: AdminProductMediaViewerProps) {
  const [failedVideo, setFailedVideo] = useState(false);
  const [failedStill, setFailedStill] = useState(false);

  return (
    <div className="space-y-3">
      {videoUrl && !failedVideo ? (
        <video
          src={videoUrl}
          poster={(posterUrl === undefined ? thumbnailUrl : posterUrl) ?? undefined}
          aria-label={`Product video preview for ${title}`}
          controls
          playsInline
          preload="none"
          onError={() => setFailedVideo(true)}
          className="max-h-[65dvh] w-full rounded-xl bg-black object-contain"
        >
          Your browser cannot play this video.
        </video>
      ) : (
        <>
          {videoUrl && failedVideo && (
            <p role="status" className="flex items-center gap-2 text-sm text-amber-200">
              <VideoOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              Video preview could not be loaded. The product remains unchanged.
            </p>
          )}
          {thumbnailUrl && !failedStill ? (
            <img
              src={thumbnailUrl}
              alt={`Product media for ${title}`}
              loading="lazy"
              onError={() => setFailedStill(true)}
              className="max-h-[65dvh] w-full rounded-xl object-contain"
            />
          ) : (
            <p
              role="status"
              className="flex items-center gap-2 rounded-xl border border-border p-4 text-sm text-muted-foreground"
            >
              <ImageOff className="h-5 w-5 shrink-0" aria-hidden="true" />
              {thumbnailUrl
                ? "Still image could not be loaded."
                : "No still image is attached to this product."}
            </p>
          )}
        </>
      )}
      <p className="text-xs text-muted-foreground">
        Read-only preview. Product media availability and upload rights are checked separately.
      </p>
    </div>
  );
}
