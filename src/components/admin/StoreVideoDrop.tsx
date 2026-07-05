import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { Loader2, Video as VideoIcon } from "lucide-react";

type SignedUpload = { signedUrl: string; publicUrl: string };

const ALLOWED = new Set(["video/mp4", "video/webm", "video/quicktime"]);
const MAX_BYTES = 50 * 1024 * 1024; // 50MB — mirrors typical Shopify/Shopee jersey clip cap

/**
 * Drag-drop + file picker uploader for a single product video. Reuses the
 * same signed-URL/RLS pattern as StoreImageDrop; only mp4/webm/mov, capped
 * at 50MB. Never blanks the screen on failure — surfaces the reason via toast.
 */
export function StoreVideoDrop({
  getSignedUrl,
  onUploaded,
  label = "Drop MP4/WEBM (≤50MB) or click to upload",
}: {
  getSignedUrl: (ext: string, opts?: { contentType?: string; size?: number }) => Promise<SignedUpload>;
  onUploaded: (asset: { publicUrl: string; name: string }) => void | Promise<void>;
  label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      if (!ALLOWED.has(file.type)) {
        const msg = "Unsupported format — use MP4, WEBM, or MOV";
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
      setBusy(true);
      try {
        const ext =
          ((file.name.split(".").pop() || "mp4").toLowerCase().match(/^[a-z0-9]{2,5}$/)?.[0]) ||
          "mp4";
        const { signedUrl, publicUrl } = await getSignedUrl(ext, {
          contentType: file.type || "video/mp4",
          size: file.size,
        });
        const res = await fetch(signedUrl, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type || "video/mp4" },
        });
        if (!res.ok) throw new Error(`Upload failed (${res.status})`);
        await onUploaded({ publicUrl, name: file.name });
        toast.success("Video uploaded");
      } catch (e) {
        const msg = e instanceof Error ? e.message : "unknown error";
        setError(msg);
        toast.error(`Couldn't upload: ${msg}`);
      } finally {
        setBusy(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [getSignedUrl, onUploaded],
  );


  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setHover(true);
      }}
      onDragLeave={() => setHover(false)}
      onDrop={(e) => {
        e.preventDefault();
        setHover(false);
        const f = e.dataTransfer.files?.[0];
        if (f) void handleFile(f);
      }}
      onClick={() => inputRef.current?.click()}
      className={`flex min-h-[7rem] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-4 text-sm transition ${
        error
          ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
          : hover
            ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-100"
            : "border-emerald-900/40 text-emerald-200/60 hover:bg-emerald-500/5"
      }`}
    >
      {busy ? (
        <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
      ) : (
        <>
          <VideoIcon className="h-5 w-5" />
          <span className="mt-2 text-center">{label}</span>
          {error && (
            <span className="mt-1 text-center text-[11px] text-rose-200">{error}</span>
          )}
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
  );
}
