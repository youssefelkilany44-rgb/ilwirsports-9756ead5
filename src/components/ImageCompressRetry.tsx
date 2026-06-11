import { useState, useCallback } from "react";
import { AlertTriangle, RotateCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  compressImage,
  uploadWithoutCompression,
  ImageTooLargeError,
  ImageCompressionFailedError,
  DEFAULT_MAX_IMAGE_BYTES,
  type CompressOptions,
} from "@/lib/image-compress";

type Props = {
  file: File;
  onReady: (file: File) => void;
  onCancel?: () => void;
  /** Override the 10MB default per screen. */
  maxBytes?: number;
  compressOptions?: Omit<CompressOptions, "maxBytes">;
};

type Phase = "idle" | "working" | "too-large" | "failed";

/**
 * Drop-in UI that wraps `compressImage` with:
 *  - a retry button (re-runs compression in-place, no reload)
 *  - an "Upload without compression" fallback with warning + confirm
 */
export function ImageCompressRetry({
  file,
  onReady,
  onCancel,
  maxBytes = DEFAULT_MAX_IMAGE_BYTES,
  compressOptions,
}: Props) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setPhase("working");
    setError(null);
    try {
      const out = await compressImage(file, { ...compressOptions, maxBytes });
      onReady(out);
      setPhase("idle");
    } catch (e) {
      if (e instanceof ImageTooLargeError) {
        setPhase("too-large");
        setError(e.message);
      } else if (e instanceof ImageCompressionFailedError) {
        setPhase("failed");
        setError("Couldn't process this image in your browser.");
      } else {
        setPhase("failed");
        setError(e instanceof Error ? e.message : "Compression failed");
      }
    }
  }, [file, maxBytes, compressOptions, onReady]);

  const uploadOriginal = useCallback(() => {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    const ok = window.confirm(
      `Upload the original image without compression?\n\nIt's ${mb}MB and may upload slowly or fail on a weak connection.`,
    );
    if (!ok) return;
    onReady(uploadWithoutCompression(file));
  }, [file, onReady]);

  if (phase === "idle") {
    return (
      <Button onClick={run} size="sm">
        <Upload className="h-4 w-4 mr-2" />
        Prepare image
      </Button>
    );
  }

  if (phase === "working") {
    return <p className="text-sm text-muted-foreground">Compressing…</p>;
  }

  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/40 bg-destructive/5 p-3 space-y-2"
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
        <div className="text-sm">
          <p className="font-medium text-destructive">
            {phase === "too-large" ? "Image too large" : "Compression failed"}
          </p>
          {error && <p className="text-muted-foreground mt-0.5">{error}</p>}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={run}>
          <RotateCw className="h-4 w-4 mr-2" />
          Try again
        </Button>
        {phase === "failed" && (
          <Button size="sm" variant="ghost" onClick={uploadOriginal}>
            Upload without compression
          </Button>
        )}
        {onCancel && (
          <Button size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );
}
