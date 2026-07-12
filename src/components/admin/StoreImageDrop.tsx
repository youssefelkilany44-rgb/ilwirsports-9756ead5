import { useState, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Upload, Loader2, X, RotateCcw } from "lucide-react";
import { compressImage } from "@/lib/image-compress";

type SignedUpload = { signedUrl: string; publicUrl: string };

export type UploadedAsset = { publicUrl: string; name: string };

// Client-side gate — mirrors the server policy so uploads are blocked BEFORE
// we spend a signed URL. Kept liberal (any image/*) with a 25MB cap.
const ACCEPTED_IMAGE_MIME = /^image\//;
const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

/**
 * PUT with progress + cancel via XHR. Fetch can't report upload progress.
 */
function xhrPut(
  url: string,
  body: Blob,
  contentType: string,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    signal.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.send(body);
  });
}

/**
 * Drag-drop + file picker uploader for store-assets. Compresses each file,
 * PUTs to the signed URL with progress + cancel, calls onUploaded once per
 * successful file. Multi-file friendly; on error shows an inline retry button.
 */
export function StoreImageDrop({
  getSignedUrl,
  onUploaded,
  multiple = true,
  label = "Drop images or click to upload",
  compact = false,
}: {
  getSignedUrl: (
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) => Promise<SignedUpload>;
  onUploaded: (asset: UploadedAsset) => void | Promise<void>;
  multiple?: boolean;
  label?: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; pct: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastFilesRef = useRef<File[] | null>(null);

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      setError(null);
      const raw = Array.from(files);
      // Block wrong types / oversize BEFORE requesting any signed URL.
      const badType = raw.filter((f) => !ACCEPTED_IMAGE_MIME.test(f.type));
      const tooBig = raw.filter(
        (f) => ACCEPTED_IMAGE_MIME.test(f.type) && f.size > MAX_IMAGE_BYTES,
      );
      if (badType.length) {
        const msg = `Rejected ${badType.length} file(s) — images only`;
        setError(msg);
        toast.error(msg);
      }
      if (tooBig.length) {
        const first = tooBig[0];
        const msg = `${first.name} is too large (${(first.size / 1024 / 1024).toFixed(1)}MB) — max 25MB`;
        setError(msg);
        toast.error(msg);
      }
      const list = raw.filter((f) => ACCEPTED_IMAGE_MIME.test(f.type) && f.size <= MAX_IMAGE_BYTES);
      if (list.length === 0) return;
      lastFilesRef.current = list;
      setBusy(true);
      setProgress({ done: 0, total: list.length, pct: 0 });
      const ac = new AbortController();
      abortRef.current = ac;
      for (let i = 0; i < list.length; i++) {
        if (ac.signal.aborted) break;
        const file = list[i];
        try {
          const compressed = await compressImage(file).catch(() => file);
          const ext =
            (compressed.name.split(".").pop() || "jpg")
              .toLowerCase()
              .match(/^[a-z0-9]{2,5}$/)?.[0] || "jpg";
          const { signedUrl, publicUrl } = await getSignedUrl(ext, {
            contentType: compressed.type || "image/jpeg",
            size: compressed.size,
          });
          await xhrPut(
            signedUrl,
            compressed,
            compressed.type || "image/jpeg",
            (pct) => setProgress({ done: i, total: list.length, pct }),
            ac.signal,
          );
          await onUploaded({ publicUrl, name: file.name });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "unknown error";
          setError(`${file.name}: ${msg}`);
          toast.error(`Couldn't upload ${file.name}: ${msg}`);
          break; // stop batch on first error — user can retry
        }
        setProgress({ done: i + 1, total: list.length, pct: 100 });
      }
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
    },
    [getSignedUrl, onUploaded],
  );

  const cancel = () => abortRef.current?.abort();
  const retry = () => {
    if (lastFilesRef.current?.length) void handleFiles(lastFilesRef.current);
  };

  return (
    <div className="flex flex-col gap-1">
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!busy) setHover(true);
        }}
        onDragLeave={() => setHover(false)}
        onDrop={(e) => {
          e.preventDefault();
          setHover(false);
          if (busy) return;
          if (e.dataTransfer.files) void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !busy && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed transition ${
          error
            ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
            : hover
              ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-100"
              : "border-emerald-900/40 text-emerald-200/60 hover:bg-emerald-500/5"
        } ${compact ? "h-20 w-20 text-xs" : "min-h-[7rem] p-4 text-sm"} ${busy ? "cursor-progress" : ""}`}
      >
        {busy ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
            {progress && (
              <>
                <span className="mt-1 text-[10px]">
                  {progress.done}/{progress.total} · {progress.pct}%
                </span>
                {!compact && (
                  <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-emerald-950">
                    <div
                      className="h-full bg-emerald-400 transition-[width]"
                      style={{ width: `${progress.pct}%` }}
                    />
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <>
            <Upload className="h-5 w-5" />
            {!compact && <span className="mt-2 text-center">{label}</span>}
            {!compact && error && (
              <span className="mt-1 text-center text-[11px] text-rose-200">{error}</span>
            )}
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          multiple={multiple}
          className="hidden"
          onChange={(e) => e.target.files && handleFiles(e.target.files)}
        />
      </div>
      {!compact && (busy || (error && lastFilesRef.current)) && (
        <div className="flex items-center justify-end gap-2">
          {busy && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                cancel();
              }}
              className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] text-rose-200 ring-1 ring-rose-400/30"
            >
              <X className="h-3 w-3" /> Cancel
            </button>
          )}
          {!busy && error && lastFilesRef.current && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                retry();
              }}
              className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] text-emerald-200 ring-1 ring-emerald-400/30"
            >
              <RotateCcw className="h-3 w-3" /> Retry
            </button>
          )}
        </div>
      )}
    </div>
  );
}
