import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Video as VideoIcon, X, RotateCcw } from "lucide-react";

type SignedUpload = { signedUrl: string; publicUrl: string };

// Client-side gate — matches the server policy (mp4/webm/mov ≤ 50MB) so a
// bad file never spends a signed URL.
const ALLOWED = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_BYTES = 50 * 1024 * 1024;

/** PUT with progress + cancel via XHR (fetch can't report upload progress). */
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
 * Drag-drop + file picker uploader for a single product video with progress,
 * cancel, and retry. Reuses the same signed-URL/RLS pattern as StoreImageDrop.
 */
export function StoreVideoDrop({
  getSignedUrl,
  onUploaded,
  label = "Drop MP4/WEBM (≤50MB) or click to upload",
}: {
  getSignedUrl: (
    ext: string,
    opts?: { contentType?: string; size?: number },
  ) => Promise<SignedUpload>;
  onUploaded: (asset: { publicUrl: string; name: string; file: File }) => void | Promise<void>;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  const [pct, setPct] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const lastFileRef = useRef<File | null>(null);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      // Pre-flight, before any signed URL is minted.
      if (!ALLOWED.has(file.type)) {
        const msg = `Unsupported format (${file.type || "unknown"}) — use MP4, WEBM, or MOV`;
        setError(msg);
        toast.error(msg);
        return;
      }
      if (file.size > MAX_BYTES) {
        const msg = `Too large (${(file.size / 1024 / 1024).toFixed(1)}MB) — max 50MB`;
        setError(msg);
        toast.error(msg);
        return;
      }
      lastFileRef.current = file;
      setBusy(true);
      setPct(0);
      const ac = new AbortController();
      abortRef.current = ac;
      try {
        const ext =
          (file.name.split(".").pop() || "mp4").toLowerCase().match(/^[a-z0-9]{2,5}$/)?.[0] ||
          "mp4";
        const { signedUrl, publicUrl } = await getSignedUrl(ext, {
          contentType: file.type || "video/mp4",
          size: file.size,
        });
        await xhrPut(signedUrl, file, file.type || "video/mp4", setPct, ac.signal);
        await onUploaded({ publicUrl, name: file.name, file });
        toast.success("Video uploaded");
      } catch (e) {
        const msg = e instanceof Error ? e.message : "unknown error";
        setError(msg);
        toast.error(`Couldn't upload: ${msg}`);
      } finally {
        abortRef.current = null;
        setBusy(false);
        setPct(0);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [getSignedUrl, onUploaded],
  );

  const cancel = () => abortRef.current?.abort();
  const retry = () => {
    if (lastFileRef.current) void handleFile(lastFileRef.current);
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
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        onClick={() => !busy && inputRef.current?.click()}
        className={`flex min-h-[7rem] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-4 text-sm transition ${
          error
            ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
            : hover
              ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-100"
              : "border-emerald-900/40 text-emerald-200/60 hover:bg-emerald-500/5"
        } ${busy ? "cursor-progress" : ""}`}
      >
        {busy ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
            <span className="mt-1 text-[10px]">{pct}%</span>
            <div className="mt-1 h-1 w-32 overflow-hidden rounded-full bg-emerald-950">
              <div
                className="h-full bg-emerald-400 transition-[width]"
                style={{ width: `${pct}%` }}
              />
            </div>
          </>
        ) : (
          <>
            <VideoIcon className="h-5 w-5" />
            <span className="mt-2 text-center">{label}</span>
            {error && <span className="mt-1 text-center text-[11px] text-rose-200">{error}</span>}
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="video/mp4,video/webm,video/quicktime"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
          }}
        />
      </div>
      {(busy || (error && lastFileRef.current)) && (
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
          {!busy && error && lastFileRef.current && (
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
