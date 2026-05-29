// Mobile-friendly media uploader: tap a tile → pick file → progress bar →
// success or retry. No ambient animations (motion policy).
import { useRef } from "react";
import { Camera, RefreshCw, Upload, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  type UploadBucket,
  type UploadResult,
  useMediaUpload,
} from "@/hooks/use-media-upload";

interface MediaUploaderProps {
  bucket: UploadBucket;
  /** Function that returns the storage key (path) for a picked file. */
  buildPath: (file: File) => string;
  /** Comma-separated accept attribute, e.g. "image/*" or "image/*,video/*". */
  accept?: string;
  /** Trigger phone camera on mobile. */
  capture?: "user" | "environment";
  /** Override max bytes (defaults: 25 MB photo / 200 MB video). */
  maxBytes?: number;
  upsert?: boolean;
  /** Optional label for the tap target. */
  label?: string;
  /** Called after a successful upload. */
  onUploaded?: (result: UploadResult, file: File) => void;
  className?: string;
}

export function MediaUploader({
  bucket,
  buildPath,
  accept = "image/*",
  capture,
  maxBytes,
  upsert,
  label = "Upload",
  onUploaded,
  className,
}: MediaUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);
  const { upload, reset, status, progress, error, attempt } = useMediaUpload();

  const handlePick = () => inputRef.current?.click();

  const doUpload = async (file: File) => {
    lastFileRef.current = file;
    try {
      const res = await upload({
        bucket,
        path: buildPath(file),
        file,
        maxBytes,
        upsert,
      });
      onUploaded?.(res, file);
    } catch {
      /* error already exposed via hook */
    }
  };

  const onChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow re-picking same file
    if (file) void doUpload(file);
  };

  const retry = () => {
    if (lastFileRef.current) void doUpload(lastFileRef.current);
  };

  const isBusy = status === "uploading" || status === "retrying" || status === "validating";

  return (
    <div className={cn("w-full", className)}>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture={capture}
        className="hidden"
        onChange={onChange}
      />

      {status === "idle" || status === "success" ? (
        <Button
          type="button"
          onClick={handlePick}
          size="lg"
          variant="outline"
          className="h-14 w-full justify-center gap-2 rounded-2xl text-base"
        >
          {capture ? <Camera className="h-5 w-5" /> : <Upload className="h-5 w-5" />}
          {label}
        </Button>
      ) : null}

      {isBusy ? (
        <div
          className="rounded-2xl border border-border bg-card p-4"
          role="status"
          aria-live="polite"
        >
          <div className="mb-2 flex items-center justify-between text-sm text-muted-foreground">
            <span>
              {status === "retrying" ? `Retrying… (attempt ${attempt + 1})` : "Uploading…"}
            </span>
            <span className="tabular-nums">{progress}%</span>
          </div>
          <Progress value={progress} className="h-2" />
        </div>
      ) : null}

      {status === "error" ? (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
          role="alert"
        >
          <span className="line-clamp-2">{error ?? "Upload failed"}</span>
          <div className="flex shrink-0 gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={reset} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </Button>
            <Button type="button" size="sm" onClick={retry}>
              <RefreshCw className="mr-1 h-4 w-4" /> Retry
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
