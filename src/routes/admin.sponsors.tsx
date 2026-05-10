import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  listSponsors,
  upsertSponsor,
  deleteSponsor,
  getSponsorAssetUploadUrl,
} from "@/lib/admin.functions";
import { compressImage } from "@/lib/image-compress";
import {
  clearPendingFile,
  loadPendingFile,
  putWithProgress,
  savePendingFile,
} from "@/lib/pending-uploads";
import { Building2, Trash2, Plus, Upload, X, ImageIcon, RotateCw, Search, ArrowUpDown, ArrowUp, ArrowDown, Filter } from "lucide-react";
import { useMemo } from "react";

type UploadKind = "logo" | "banner";
type UploadStatus = "queued" | "uploading" | "cancelled" | "failed" | "succeeded";
type PendingUpload = {
  file: File;
  previewUrl: string;
  error: string;
  status: UploadStatus;
};

export const Route = createFileRoute("/admin/sponsors")({ component: SponsorsPage });

type SponsorForm = {
  id?: string;
  name: string;
  description?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  website?: string | null;
  tier?: string | null;
  active: boolean;
  featured: boolean;
  homepage_visible: boolean;
  sort_order: number;
};

const blank: SponsorForm = {
  name: "",
  description: "",
  logo_url: "",
  banner_url: "",
  website: "",
  tier: "",
  active: true,
  featured: false,
  homepage_visible: true,
  sort_order: 0,
};

function SponsorsPage() {
  const list = useServerFn(listSponsors);
  const upsert = useServerFn(upsertSponsor);
  const del = useServerFn(deleteSponsor);
  const getUpload = useServerFn(getSponsorAssetUploadUrl);
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({ queryKey: ["admin-sponsors"], queryFn: () => list() });
  const [editing, setEditing] = useState<SponsorForm | null>(null);
  const [uploading, setUploading] = useState<{ logo: boolean; banner: boolean }>({
    logo: false,
    banner: false,
  });
  const [progress, setProgress] = useState<{ logo: number; banner: number }>({
    logo: 0,
    banner: 0,
  });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, setPending] = useState<{ logo: PendingUpload | null; banner: PendingUpload | null }>({
    logo: null,
    banner: null,
  });
  const [succeeded, setSucceeded] = useState<{ logo: boolean; banner: boolean }>({
    logo: false,
    banner: false,
  });
  const [serverErrors, setServerErrors] = useState<{ logo: string | null; banner: string | null }>({
    logo: null,
    banner: null,
  });
  const abortRef = useRef<{ logo: AbortController | null; banner: AbortController | null }>({
    logo: null,
    banner: null,
  });
  // Guards auto-resume to once per restored file per page load.
  const resumedRef = useRef<Set<string>>(new Set());
  const [liveMessage, setLiveMessage] = useState<string>("");
  const busy = uploading.logo || uploading.banner;

  // Scope persisted pending files to whichever sponsor draft we're editing.
  const draftKey = editing?.id || "new";
  const pendingKey = (kind: UploadKind) => `sponsor:${draftKey}:${kind}`;

  // Rehydrate failed/interrupted uploads from IndexedDB on edit open and auto-resume.
  useEffect(() => {
    if (!editing) return;
    let cancelled = false;
    (async () => {
      for (const kind of ["logo", "banner"] as const) {
        const key = pendingKey(kind);
        const file = await loadPendingFile(key);
        if (cancelled || !file) continue;
        const fingerprint = `${key}:${file.name}:${file.size}:${file.lastModified}`;
        const previewUrl = URL.createObjectURL(file);
        let shouldResume = false;
        setPending((p) => {
          if (p[kind]) return p;
          shouldResume = true;
          return {
            ...p,
            [kind]: {
              file,
              previewUrl,
              error: "",
              status: "queued",
            },
          };
        });
        // Only auto-resume once per restored file per page load.
        if (shouldResume && !resumedRef.current.has(fingerprint)) {
          resumedRef.current.add(fingerprint);
          uploadAsset(kind, file);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);

  const websiteError = (() => {
    const v = editing?.website?.trim();
    if (!v) return null;
    try {
      const u = new URL(v);
      if (!/^https?:$/.test(u.protocol)) return "Use http:// or https://";
      return null;
    } catch {
      return "Enter a valid URL (e.g. https://example.com)";
    }
  })();

  const save = useMutation({
    mutationFn: (v: SponsorForm) => upsert({ data: clean(v) as any }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-sponsors"] });
      setEditing(null);
    },
    onError: (err: any) => {
      // Route server-side asset validation errors to the matching uploader.
      const msg: string = err?.message ?? "";
      const next = { logo: null as string | null, banner: null as string | null };
      const lower = msg.toLowerCase();
      if (lower.includes("logo")) next.logo = msg;
      if (lower.includes("banner")) next.banner = msg;
      setServerErrors(next);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-sponsors"] }),
  });

  async function uploadAsset(kind: UploadKind, rawFile: File) {
    setUploadError(null);
    setServerErrors((s) => ({ ...s, [kind]: null }));
    if (!rawFile.type.startsWith("image/")) {
      setUploadError("Please choose an image file (PNG, JPG, WEBP, SVG).");
      return;
    }
    if (rawFile.size > 15 * 1024 * 1024) {
      setUploadError("Image must be under 15 MB before compression.");
      return;
    }

    const previewUrl = URL.createObjectURL(rawFile);
    setPending((p) => {
      const prev = p[kind];
      if (prev) URL.revokeObjectURL(prev.previewUrl);
      return {
        ...p,
        [kind]: { file: rawFile, previewUrl, error: "", status: "uploading" },
      };
    });
    savePendingFile(pendingKey(kind), rawFile).catch(() => {});

    setProgress((pr) => ({ ...pr, [kind]: 0 }));
    setUploading((u) => ({ ...u, [kind]: true }));
    setLiveMessage(`${kind} upload started.`);
    const ctrl = new AbortController();
    abortRef.current[kind] = ctrl;
    try {
      const file = await compressImage(rawFile, {
        maxWidth: kind === "logo" ? 800 : 1920,
        maxHeight: kind === "logo" ? 800 : 1080,
        quality: 0.82,
        mimeType: "image/webp",
      });

      const ext = (file.name.split(".").pop() || "webp").toLowerCase();
      const { signedUrl, publicUrl } = await getUpload({ data: { kind, ext } });

      // Auto-retry transient failures with limited exponential backoff.
      // Retry only on: network errors, HTTP 429 (rate-limit), and HTTP 5xx (server).
      // Do NOT retry: 4xx validation errors (other than 429) or AbortError — surfaced for manual Retry.
      const MAX_ATTEMPTS = 3;
      const backoffMs = [600, 1600, 3500];
      let lastErr: any;
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        try {
          setProgress((pr) => ({ ...pr, [kind]: 0 }));
          await putWithProgress(signedUrl, file, {
            contentType: file.type,
            signal: ctrl.signal,
            onProgress: (frac) => setProgress((pr) => ({ ...pr, [kind]: frac })),
          });
          lastErr = null;
          break;
        } catch (e: any) {
          lastErr = e;
          if (e?.name === "AbortError") throw e;
          const status: number | undefined = e?.status;
          const isNetwork = !!e?.isNetwork || /^Network error/.test(e?.message ?? "");
          const isRateLimit = status === 429;
          const isServer = typeof status === "number" && status >= 500 && status < 600;
          const transient = isNetwork || isRateLimit || isServer;

          if (!transient) throw e; // 4xx (except 429) — surface immediately
          if (attempt === MAX_ATTEMPTS) {
            const reason = isRateLimit
              ? `rate limited (HTTP 429)`
              : isServer
                ? `server error (HTTP ${status})`
                : `network error`;
            const exhausted = new Error(
              `${kind} upload failed after ${MAX_ATTEMPTS} attempts — ${reason}. Check your connection and tap Retry.`,
            );
            throw exhausted;
          }

          // Honor Retry-After when the server provides it (429/503), capped to keep UX snappy.
          const serverHint = typeof e?.retryAfter === "number" ? e.retryAfter : 0;
          const delay = Math.min(
            Math.max(backoffMs[attempt - 1], serverHint),
            15_000,
          );
          const reasonShort = isRateLimit
            ? "rate limited"
            : isServer
              ? `server error ${status}`
              : "network error";
          setLiveMessage(
            `${kind} upload hit a ${reasonShort}. Retrying in ${Math.round(delay / 1000)}s (attempt ${attempt + 1} of ${MAX_ATTEMPTS})…`,
          );
          await new Promise((r) => setTimeout(r, delay));
          if (ctrl.signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
        }
      }
      if (lastErr) throw lastErr;

      setEditing((e) =>
        e ? { ...e, [kind === "logo" ? "logo_url" : "banner_url"]: publicUrl } : e,
      );
      setPending((p) => {
        if (p[kind]) URL.revokeObjectURL(p[kind]!.previewUrl);
        return { ...p, [kind]: null };
      });
      clearPendingFile(pendingKey(kind)).catch(() => {});
      setSucceeded((s) => ({ ...s, [kind]: true }));
      setLiveMessage(`${kind} uploaded successfully.`);
      window.setTimeout(
        () => setSucceeded((s) => ({ ...s, [kind]: false })),
        2500,
      );
    } catch (err: any) {
      const aborted = err?.name === "AbortError";
      const msg = aborted
        ? "Upload cancelled — tap retry to try again."
        : err?.message ?? "Upload failed";
      if (!aborted) setUploadError(msg);
      setPending((p) =>
        p[kind]
          ? {
              ...p,
              [kind]: {
                ...p[kind]!,
                error: msg,
                status: aborted ? "cancelled" : "failed",
              },
            }
          : p,
      );
      setLiveMessage(
        aborted ? `${kind} upload cancelled.` : `${kind} upload failed: ${msg}`,
      );
    } finally {
      abortRef.current[kind] = null;
      setUploading((u) => ({ ...u, [kind]: false }));
    }
  }

  function retryUpload(kind: UploadKind) {
    const p = pending[kind];
    if (p && !uploading[kind]) uploadAsset(kind, p.file);
  }

  function cancelUpload(kind: UploadKind) {
    abortRef.current[kind]?.abort();
  }

  function cancelPending(kind: UploadKind) {
    if (uploading[kind]) return; // don't allow clearing during upload
    setPending((p) => {
      if (p[kind]) URL.revokeObjectURL(p[kind]!.previewUrl);
      return { ...p, [kind]: null };
    });
    clearPendingFile(pendingKey(kind)).catch(() => {});
  }

  return (
    <div className="p-6 md:p-10">
      {/* Global aria-live region for screen-reader announcements of upload status. */}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="sr-only"
      >
        {liveMessage}
      </div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Building2 className="h-6 w-6 text-emerald-300" />
          <h1 className="font-display text-3xl font-bold text-emerald-50">Sponsors</h1>
        </div>
        <button
          onClick={() => setEditing({ ...blank })}
          className="flex items-center gap-2 rounded-full bg-emerald-500/20 px-4 py-2 text-sm text-emerald-50 ring-1 ring-emerald-400/30 hover:bg-emerald-500/30"
        >
          <Plus className="h-4 w-4" /> New sponsor
        </button>
      </div>

      <div className="mt-8 grid gap-3">
        {isLoading && <p className="text-emerald-200/50">Loading…</p>}
        {(data ?? []).map((s: any) => (
          <div
            key={s.id}
            className="flex items-center justify-between gap-4 rounded-2xl border border-emerald-900/40 bg-black/40 p-4"
          >
            <div className="flex min-w-0 items-center gap-4">
              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-emerald-950/40 ring-1 ring-emerald-900/40">
                {s.logo_url && (
                  <img src={s.logo_url} alt="" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-base text-emerald-50">{s.name}</p>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] uppercase tracking-wider">
                  {s.tier && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-200">{s.tier}</span>}
                  {s.featured && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-emerald-200">featured</span>}
                  {!s.active && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-200">inactive</span>}
                  {!s.homepage_visible && <span className="rounded-full bg-stone-500/15 px-2 py-0.5 text-stone-200">hidden</span>}
                </div>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() => setEditing({ ...blank, ...s })}
                className="rounded-full bg-emerald-500/15 px-3 py-1.5 text-xs text-emerald-100 ring-1 ring-emerald-400/30 hover:bg-emerald-500/25"
              >
                Edit
              </button>
              <button
                onClick={() => confirm(`Delete ${s.name}?`) && remove.mutate(s.id)}
                className="rounded-full bg-rose-500/15 p-1.5 text-rose-200 ring-1 ring-rose-400/30 hover:bg-rose-500/25"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-2xl rounded-3xl border border-emerald-900/50 bg-[#02080a] p-6 shadow-2xl">
            <h2 className="font-display text-xl font-bold text-emerald-50">
              {editing.id ? "Edit sponsor" : "New sponsor"}
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label="Name">
                <input
                  value={editing.name}
                  onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Tier">
                <input
                  value={editing.tier ?? ""}
                  onChange={(e) => setEditing({ ...editing, tier: e.target.value })}
                  placeholder="gold / silver / partner"
                  className={inputCls}
                />
              </Field>
              <Field label="Website">
                <input
                  type="url"
                  inputMode="url"
                  placeholder="https://example.com"
                  value={editing.website ?? ""}
                  onChange={(e) => setEditing({ ...editing, website: e.target.value })}
                  className={inputCls}
                  aria-invalid={!!websiteError}
                />
                {websiteError && (
                  <p className="mt-1 text-[11px] text-rose-400">{websiteError}</p>
                )}
              </Field>
              <Field label="Sort order">
                <input
                  type="number"
                  value={editing.sort_order}
                  onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) || 0 })}
                  className={inputCls}
                />
              </Field>
              <Field label="Description" full>
                <textarea
                  rows={3}
                  value={editing.description ?? ""}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className={inputCls}
                />
              </Field>
              <Field label="Logo">
                <ImageUploader
                  kind="logo"
                  url={editing.logo_url}
                  uploading={uploading.logo}
                  progress={progress.logo}
                  aspect="square"
                  pending={pending.logo}
                  succeeded={succeeded.logo}
                  serverError={serverErrors.logo}
                  onPick={(file) => uploadAsset("logo", file)}
                  onRetry={() => retryUpload("logo")}
                  onCancelUpload={() => cancelUpload("logo")}
                  onCancelPending={() => cancelPending("logo")}
                  onClear={() => {
                    setEditing({ ...editing, logo_url: null });
                    setServerErrors((s) => ({ ...s, logo: null }));
                  }}
                />
              </Field>
              <Field label="Banner">
                <ImageUploader
                  kind="banner"
                  url={editing.banner_url}
                  uploading={uploading.banner}
                  progress={progress.banner}
                  aspect="wide"
                  pending={pending.banner}
                  succeeded={succeeded.banner}
                  serverError={serverErrors.banner}
                  onPick={(file) => uploadAsset("banner", file)}
                  onRetry={() => retryUpload("banner")}
                  onCancelUpload={() => cancelUpload("banner")}
                  onCancelPending={() => cancelPending("banner")}
                  onClear={() => {
                    setEditing({ ...editing, banner_url: null });
                    setServerErrors((s) => ({ ...s, banner: null }));
                  }}
                />
              </Field>
              <Toggle label="Active" value={editing.active} onChange={(v) => setEditing({ ...editing, active: v })} />
              <Toggle label="Featured" value={editing.featured} onChange={(v) => setEditing({ ...editing, featured: v })} />
              <Toggle
                label="Homepage visible"
                value={editing.homepage_visible}
                onChange={(v) => setEditing({ ...editing, homepage_visible: v })}
              />
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setEditing(null)} className="rounded-full px-4 py-2 text-sm text-emerald-200/60">
                Cancel
              </button>
              <button
                onClick={() => save.mutate(editing)}
                disabled={save.isPending || busy || !editing.name.trim() || !!websiteError}
                className="rounded-full bg-emerald-500 px-5 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {save.isPending ? "Saving…" : "Save"}
              </button>
            </div>
            {uploadError && (
              <p className="mt-2 text-xs text-rose-400">{uploadError}</p>
            )}
            {save.error && (
              <pre className="mt-2 whitespace-pre-wrap text-xs text-rose-400">
                {(save.error as any).message}
              </pre>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2 text-sm text-emerald-50 outline-none focus:border-emerald-500/50";

function Field({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-[11px] uppercase tracking-widest text-emerald-200/50">{label}</span>
      {children}
    </label>
  );
}

function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-emerald-900/40 bg-black/40 px-3 py-2">
      <span className="text-sm text-emerald-100">{label}</span>
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="accent-emerald-500" />
    </label>
  );
}

function clean<T extends Record<string, any>>(v: T): T {
  const out: any = { ...v };
  for (const k of Object.keys(out)) {
    if (out[k] === "") out[k] = null;
  }
  if (!out.id) delete out.id;
  return out;
}

function ImageUploader({
  kind,
  url,
  uploading,
  progress,
  aspect,
  pending,
  succeeded,
  serverError,
  onPick,
  onRetry,
  onCancelUpload,
  onCancelPending,
  onClear,
}: {
  kind: UploadKind;
  url: string | null | undefined;
  uploading: boolean;
  progress: number;
  aspect: "square" | "wide";
  pending?: PendingUpload | null;
  succeeded?: boolean;
  serverError?: string | null;
  onPick: (file: File) => void;
  onRetry?: () => void;
  onCancelUpload?: () => void;
  onCancelPending?: () => void;
  onClear: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const aspectCls = aspect === "square" ? "aspect-square" : "aspect-[16/6]";

  const displayUrl = url || pending?.previewUrl || null;
  const showRetry = !!pending && !uploading && !url && pending.status !== "succeeded";
  const pct = Math.round((progress ?? 0) * 100);

  const status: UploadStatus = uploading
    ? "uploading"
    : serverError
      ? "failed"
      : pending?.status === "cancelled"
        ? "cancelled"
        : pending?.status === "failed"
          ? "failed"
          : pending?.status === "queued"
            ? "queued"
            : succeeded || url
              ? "succeeded"
              : "queued";

  const statusLabel: Record<UploadStatus, string> = {
    queued: "Queued",
    uploading: `Uploading ${pct}%`,
    cancelled: "Cancelled",
    failed: "Failed",
    succeeded: "Uploaded",
  };
  const statusCls: Record<UploadStatus, string> = {
    queued: "bg-amber-500/20 text-amber-200 ring-amber-400/30",
    uploading: "bg-emerald-500/20 text-emerald-100 ring-emerald-400/30",
    cancelled: "bg-stone-500/20 text-stone-200 ring-stone-400/30",
    failed: "bg-rose-500/20 text-rose-100 ring-rose-400/30",
    succeeded: "bg-emerald-500/30 text-emerald-50 ring-emerald-400/40",
  };
  const showStatusPill =
    uploading || !!pending || succeeded || !!serverError || !!url;


  return (
    <div className="space-y-2">
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        if (uploading) return;
        const f = e.dataTransfer.files?.[0];
        if (f) onPick(f);
      }}
      className={`group relative ${aspectCls} w-full overflow-hidden rounded-xl border border-dashed transition ${
        drag
          ? "border-emerald-400 bg-emerald-500/10"
          : serverError
            ? "border-rose-500/70 bg-rose-500/10"
            : showRetry
              ? "border-rose-500/60 bg-rose-500/5"
              : "border-emerald-900/50 bg-black/30 hover:border-emerald-700/60"
      }`}
    >
      {showStatusPill && (
        <div
          role="status"
          aria-live="polite"
          aria-atomic="true"
          className={`absolute left-2 top-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1 ${statusCls[status]}`}
        >
          <span aria-hidden="true">{statusLabel[status]}</span>
          <span className="sr-only">{`${kind} upload status: ${statusLabel[status]}`}</span>
        </div>
      )}
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && onPick(e.target.files[0])}
      />

      {displayUrl ? (
        <>
          <img
            src={displayUrl}
            alt=""
            className={`h-full w-full object-cover ${showRetry || uploading ? "opacity-60" : ""}`}
            onError={(e) => ((e.currentTarget.style.opacity = "0.2"))}
          />
          <div className="absolute inset-0 flex items-end justify-between gap-2 bg-gradient-to-t from-black/70 via-transparent to-transparent p-2 opacity-0 transition group-hover:opacity-100">
            {showRetry && onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="flex items-center gap-1 rounded-full bg-amber-500/90 px-3 py-1 text-[11px] font-semibold text-amber-950 hover:bg-amber-400"
              >
                <RotateCw className="h-3 w-3" /> Retry
              </button>
            ) : (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
                className="flex items-center gap-1 rounded-full bg-emerald-500/90 px-3 py-1 text-[11px] font-semibold text-emerald-950 hover:bg-emerald-400 disabled:opacity-60"
              >
                <Upload className="h-3 w-3" /> Replace
              </button>
            )}
            <button
              type="button"
              onClick={showRetry ? onCancelPending : onClear}
              disabled={uploading}
              className="flex items-center gap-1 rounded-full bg-rose-500/90 px-2 py-1 text-[11px] font-semibold text-rose-50 hover:bg-rose-400 disabled:opacity-60"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          {showRetry && pending?.error && (
            <div className="absolute inset-x-0 bottom-0 bg-rose-950/80 px-2 py-1 text-[10px] text-rose-100">
              {pending.error} · tap retry
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="flex h-full w-full flex-col items-center justify-center gap-1 text-emerald-200/60 hover:text-emerald-200"
        >
          <ImageIcon className="h-5 w-5" />
          <span className="text-[11px] uppercase tracking-widest">
            {uploading ? "Uploading…" : "Click or drop image"}
          </span>
          <span className="text-[10px] text-emerald-200/40">PNG · JPG · WEBP · SVG · auto-compressed</span>
        </button>
      )}

      {uploading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 px-4 text-xs text-emerald-100">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-emerald-400 border-t-transparent" />
          <div className="w-full max-w-[180px]">
            <div
              role="progressbar"
              aria-label={`${kind} upload progress`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-valuetext={`${pct} percent`}
              className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-950/60 ring-1 ring-emerald-900/60"
            >
              <div
                className="h-full bg-emerald-400 transition-[width] duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="mt-1 flex justify-between text-[10px] text-emerald-200/70">
              <span aria-hidden="true">{pct}%</span>
              <button
                type="button"
                onClick={onCancelUpload}
                aria-label={`Cancel ${kind} upload`}
                className="text-rose-300 hover:text-rose-200"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    {(serverError || (pending?.error && !uploading)) && (
      <div
        role="alert"
        className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-[11px] text-rose-100"
      >
        <span className="font-semibold uppercase tracking-wider text-rose-200">
          {kind} {serverError ? "rejected by server" : pending?.status === "cancelled" ? "cancelled" : "upload failed"}:
        </span>{" "}
        {serverError || pending?.error}
        {pending?.file && (
          <span className="mt-0.5 block text-rose-200/70">
            File: {pending.file.name} · {(pending.file.size / 1024).toFixed(0)} KB · {pending.file.type || "unknown type"}
          </span>
        )}
        <span className="mt-1 block text-rose-200/60">
          Allowed: PNG, JPG, WEBP, SVG · Max {kind === "logo" ? "2MB" : "4MB"} (after compression)
        </span>
      </div>
    )}
    </div>
  );
}
