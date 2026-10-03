import React, { useCallback, useEffect, useState } from "react";
import {
  attachProductDigitalAsset,
  getDigitalAssetUploadUrl,
  listProductDigitalAssets,
} from "@/lib/admin.functions";
import {
  digitalAssetAcceptAttr,
  digitalAssetExt,
  validateDigitalAssetFile,
} from "@/lib/store/digital-asset-upload";

type AssetRow = {
  id: string;
  filename: string;
  mime: string | null;
  bytes: number | null;
  version: number;
  is_current: boolean;
  created_at: string;
};

function formatMB(bytes: number | null): string {
  if (bytes == null) return "unknown size";
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

/**
 * Spec 015 T021 / FR-C01 — digital file for a digital_download product.
 *
 * Staff-only surface: the panel calls staff-guarded server functions; the
 * private object is uploaded through a one-shot signed URL and attached via
 * T012 `attachDigitalAsset` (version bump, old row kept for audit).
 */
export function DigitalAssetPanel({ productId }: { productId: string | null }) {
  const [assets, setAssets] = useState<AssetRow[] | null>(null);
  const [stagedName, setStagedName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!productId) return;
    try {
      const rows = await listProductDigitalAssets({ data: { productId } });
      setAssets(rows as AssetRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the current file.");
    }
  }, [productId]);

  useEffect(() => {
    setAssets(null);
    setError(null);
    setNotice(null);
    setStagedName(null);
    if (productId) void reload();
  }, [productId, reload]);

  if (!productId) {
    return (
      <div className="mt-4 rounded-2xl border border-border bg-card p-3 sm:col-span-2">
        <div className="mb-1 text-[11px] uppercase tracking-widest text-foreground/80">
          Digital file
        </div>
        <p className="text-xs text-muted-foreground">
          Save this product as a draft first — the downloadable file attaches to a saved
          product.
        </p>
      </div>
    );
  }

  const current = assets?.find((a) => a.is_current) ?? null;
  const previousCount = Math.max(0, (assets?.length ?? 0) - (current ? 1 : 0));

  async function onPick(file: File | undefined) {
    setError(null);
    setNotice(null);
    if (!file) return;
    const check = validateDigitalAssetFile({ filename: file.name, bytes: file.size });
    if (!check.ok) {
      setStagedName(null);
      setError(check.message);
      return;
    }
    // The file stays in the input element; the Upload click reads it back.
    setStagedName(file.name);
  }

  async function onUpload() {
    if (!productId) {
      setError("Save the product as a draft first.");
      return;
    }
    const input = document.getElementById("digital-asset-file") as HTMLInputElement | null;
    const file = input?.files?.[0];
    setError(null);
    setNotice(null);
    if (!file) {
      setError("Choose a file first.");
      return;
    }
    const check = validateDigitalAssetFile({ filename: file.name, bytes: file.size });
    if (!check.ok) {
      setError(check.message);
      return;
    }
    setBusy(true);
    try {
      const ext = digitalAssetExt(file.name);
      const signed = (await getDigitalAssetUploadUrl({
        data: { productId, ext, bytes: file.size },
      })) as { signedUrl: string; token: string; path: string };
      const put = await fetch(signed.signedUrl, {
        method: "PUT",
        body: file,
        headers: { "Content-Type": file.type || "application/octet-stream" },
      });
      if (!put.ok) throw new Error("Upload failed — please try again.");
      const row = (await attachProductDigitalAsset({
        data: {
          productId,
          storage_path: signed.path,
          filename: file.name,
          mime: file.type || null,
          bytes: file.size,
        },
      })) as { version?: number };
      setNotice(
        `Attached ${file.name} as version ${row?.version ?? "latest"}. The previous file is kept for audit.`,
      );
      setStagedName(null);
      if (input) input.value = "";
      await reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed — please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-border bg-card p-3 sm:col-span-2">
      <div className="mb-1 text-[11px] uppercase tracking-widest text-foreground/80">
        Digital file — buyers download this after payment
      </div>
      {assets === null ? (
        <p className="text-xs text-muted-foreground">Loading current file…</p>
      ) : current ? (
        <p className="text-xs text-foreground/80">
          Current: <span className="font-medium">{current.filename}</span> · v
          {current.version} · {formatMB(current.bytes)}
          {previousCount > 0 &&
            ` · ${previousCount} previous version${previousCount === 1 ? "" : "s"} kept for audit`}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          No file attached yet — a digital product cannot be published without one.
        </p>
      )}
      <label
        htmlFor="digital-asset-file"
        className="mb-1 mt-3 block text-[10px] uppercase tracking-widest text-muted-foreground"
      >
        Replacement file (pdf, zip, epub, mp4, mp3, png, jpg · max 200 MB)
      </label>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          id="digital-asset-file"
          type="file"
          accept={digitalAssetAcceptAttr()}
          disabled={busy}
          onChange={(e) => void onPick(e.target.files?.[0])}
          className="min-h-[44px] flex-1 rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground/80"
        />
        <button
          type="button"
          onClick={() => void onUpload()}
          disabled={busy}
          className="min-h-[44px] rounded-xl bg-emerald-500/90 px-4 text-sm font-medium text-black disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Upload & attach"}
        </button>
      </div>
      {stagedName && !busy && (
        <p className="mt-1 text-[11px] text-muted-foreground">Ready: {stagedName}</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-xs text-rose-300">
          {error}
        </p>
      )}
      {notice && (
        <p aria-live="polite" className="mt-2 text-xs text-emerald-300">
          {notice}
        </p>
      )}
    </div>
  );
}
