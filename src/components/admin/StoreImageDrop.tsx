import { useState, useRef, useCallback } from "react";
import { toast } from "sonner";
import { Upload, Loader2 } from "lucide-react";
import { compressImage } from "@/lib/image-compress";

type SignedUpload = { signedUrl: string; publicUrl: string };

export type UploadedAsset = { publicUrl: string; name: string };

/**
 * Drag-drop + file picker uploader for store-assets. Compresses each file,
 * PUTs to the signed URL, calls onUploaded once per successful file.
 * Multi-file friendly. Fails per-file via toast, never blanks the screen.
 */
export function StoreImageDrop({
  getSignedUrl,
  onUploaded,
  multiple = true,
  label = "Drop images or click to upload",
  compact = false,
}: {
  getSignedUrl: (ext: string, opts?: { contentType?: string; size?: number }) => Promise<SignedUpload>;
  onUploaded: (asset: UploadedAsset) => void | Promise<void>;
  multiple?: boolean;
  label?: string;
  compact?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [hover, setHover] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);


  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      setError(null);
      const raw = Array.from(files);
      const rejected = raw.filter((f) => !f.type.startsWith("image/"));
      if (rejected.length) {
        const msg = `Rejected ${rejected.length} file(s) — images only`;
        setError(msg);
        toast.error(msg);
      }
      const list = raw.filter((f) => f.type.startsWith("image/"));
      if (list.length === 0) return;
      setBusy(true);
      setProgress({ done: 0, total: list.length });
      for (let i = 0; i < list.length; i++) {
        const file = list[i];
        try {
          const compressed = await compressImage(file).catch(() => file);
          const ext = ((compressed.name.split(".").pop() || "jpg").toLowerCase().match(/^[a-z0-9]{2,5}$/)?.[0]) || "jpg";
          const { signedUrl, publicUrl } = await getSignedUrl(ext, {
            contentType: compressed.type || "image/jpeg",
            size: compressed.size,
          });
          const res = await fetch(signedUrl, {
            method: "PUT",
            body: compressed,
            headers: { "Content-Type": compressed.type || "image/jpeg" },
          });
          if (!res.ok) throw new Error(`Upload failed (${res.status})`);
          await onUploaded({ publicUrl, name: file.name });
        } catch (e) {
          const msg = e instanceof Error ? e.message : "unknown error";
          setError(`${file.name}: ${msg}`);
          toast.error(`Couldn't upload ${file.name}: ${msg}`);
        }
        setProgress({ done: i + 1, total: list.length });
      }
      setBusy(false);
      setProgress(null);
      if (inputRef.current) inputRef.current.value = "";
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
        if (e.dataTransfer.files) void handleFiles(e.dataTransfer.files);
      }}
      onClick={() => inputRef.current?.click()}
      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed transition ${
        error
          ? "border-rose-400/60 bg-rose-500/10 text-rose-200"
          : hover
            ? "border-emerald-400/60 bg-emerald-500/10 text-emerald-100"
            : "border-emerald-900/40 text-emerald-200/60 hover:bg-emerald-500/5"
      } ${compact ? "h-20 w-20 text-xs" : "min-h-[7rem] p-4 text-sm"}`}
    >
      {busy ? (
        <>
          <Loader2 className="h-5 w-5 animate-spin text-emerald-300" />
          {progress && (
            <span className="mt-1 text-[10px]">{progress.done}/{progress.total}</span>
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
  );
}
