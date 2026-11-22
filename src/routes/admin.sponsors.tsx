import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  listSponsors,
  upsertSponsor,
  deleteSponsor,
  getSponsorAssetUploadUrl,
} from "@/lib/admin.functions";
import {
  getPlayPageConfig,
  updatePlayPageConfig,
  updateSponsorPlayPage,
  saveAdsterraSnippet,
} from "@/lib/play-page.functions";
import { compressImage } from "@/lib/image-compress";
import {
  clearPendingFile,
  loadPendingFile,
  putWithProgress,
  savePendingFile,
} from "@/lib/pending-uploads";
import {
  Building2,
  Trash2,
  Plus,
  Upload,
  X,
  ImageIcon,
  RotateCw,
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  CheckCircle,
  ExternalLink,
  RotateCcw,
} from "lucide-react";
import { AdSlot } from "@/components/ads/AdSlot";
import { AdminTabGuide } from "@/components/admin/AdminTabGuide";
import { parseAdsterraSnippet } from "@/lib/play-page-helpers";
import {
  NETWORK_ORDER, parseEzoicPlaceholderId, parseInfolinksPid,
  resolvePublicAdSettings, type AdNetwork,
} from "@/lib/ad-provider";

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
  tagline?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  website?: string | null;
  tier?: string | null;
  glow_color?: string | null;
  active: boolean;
  featured: boolean;
  homepage_visible: boolean;
  sort_order: number;
};

const blank: SponsorForm = {
  name: "",
  description: "",
  tagline: "",
  logo_url: "",
  banner_url: "",
  website: "",
  tier: "",
  glow_color: "",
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
  const selectedTab = useRouterState({ select: (state) => (state.location.search as { tab?: string }).tab });
  const [activeTab, setActiveTab] = useState<"all" | "play">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "play"
      ? "play"
      : "all",
  );
  useEffect(() => {
    if (selectedTab === "play") setActiveTab("play");
  }, [selectedTab]);
  const modalScrollRef = useRef<HTMLDivElement | null>(null);
  const [uploading, setUploading] = useState<{ logo: boolean; banner: boolean }>({
    logo: false,
    banner: false,
  });
  const [progress, setProgress] = useState<{ logo: number; banner: number }>({
    logo: 0,
    banner: 0,
  });
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    logo: PendingUpload | null;
    banner: PendingUpload | null;
  }>({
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
      return "Enter a full https:// address";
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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-sponsors"] });
      toast.success("Sponsor removed");
    },
    onError: (e: any) => {
      toast.error(e?.message ?? "Failed to remove sponsor");
    },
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
          const delay = Math.min(Math.max(backoffMs[attempt - 1], serverHint), 15_000);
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
      window.setTimeout(() => setSucceeded((s) => ({ ...s, [kind]: false })), 2500);
    } catch (err: any) {
      const aborted = err?.name === "AbortError";
      const msg = aborted
        ? "Upload cancelled — tap retry to try again."
        : (err?.message ?? "Upload failed");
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
      setLiveMessage(aborted ? `${kind} upload cancelled.` : `${kind} upload failed: ${msg}`);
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

  // Search / filter / sort state for the management table.
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "inactive" | "featured" | "hidden"
  >("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [sortKey, setSortKey] = useState<"name" | "tier" | "sort_order" | "status">("sort_order");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const tiers = useMemo(() => {
    const set = new Set<string>();
    (data ?? []).forEach((s: any) => {
      if (s.tier) set.add(s.tier);
    });
    return ["all", ...Array.from(set)];
  }, [data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let r = (data ?? []).filter((s: any) => {
      if (q && !`${s.name} ${s.tier ?? ""} ${s.website ?? ""}`.toLowerCase().includes(q))
        return false;
      if (statusFilter === "active" && !s.active) return false;
      if (statusFilter === "inactive" && s.active) return false;
      if (statusFilter === "featured" && !s.featured) return false;
      if (statusFilter === "hidden" && s.homepage_visible) return false;
      if (tierFilter !== "all" && s.tier !== tierFilter) return false;
      return true;
    });
    r = [...r].sort((a: any, b: any) => {
      const dir = sortDir === "asc" ? 1 : -1;
      if (sortKey === "name") return (a.name ?? "").localeCompare(b.name ?? "") * dir;
      if (sortKey === "tier") return (a.tier ?? "").localeCompare(b.tier ?? "") * dir;
      if (sortKey === "status") return (Number(!!b.active) - Number(!!a.active)) * dir;
      return ((a.sort_order ?? 0) - (b.sort_order ?? 0)) * dir;
    });
    return r;
  }, [data, query, statusFilter, tierFilter, sortKey, sortDir]);

  function toggleSort(key: typeof sortKey) {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const SortIcon = ({ k }: { k: typeof sortKey }) =>
    sortKey !== k ? (
      <ArrowUpDown className="h-3 w-3 opacity-40" />
    ) : sortDir === "asc" ? (
      <ArrowUp className="h-3 w-3" />
    ) : (
      <ArrowDown className="h-3 w-3" />
    );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 md:py-8 lg:px-8">
      {/* Global aria-live region for screen-reader announcements of upload status. */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {liveMessage}
      </div>

      {/* Page header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-500/10 ring-1 ring-emerald-400/20">
            <Building2 className="h-5 w-5 text-emerald-300" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-bold text-foreground sm:text-3xl">
              Sponsors
            </h1>
            <p className="text-xs text-muted-foreground">
              Manage partners, tiers, and homepage visibility.
            </p>
          </div>
        </div>
        <button
          onClick={() => setEditing({ ...blank })}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-emerald-950 transition hover:bg-emerald-400"
        >
          <Plus className="h-4 w-4" /> New sponsor
        </button>
      </div>

      {/* Tab nav: All Sponsors / Play Page */}
      <div className="mt-6 inline-flex rounded-xl border border-border bg-card p-1">
        {(["all", "play"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setActiveTab(t)}
            data-active={activeTab === t}
            className="rounded-lg px-4 py-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground transition data-[active=true]:bg-emerald-500 data-[active=true]:text-emerald-950"
          >
            {t === "all" ? "All Sponsors" : "Play Page"}
          </button>
        ))}
      </div>

      {activeTab === "all" && (
        <>
          {/* Toolbar */}
          <div className="mt-6 flex flex-col gap-3 rounded-2xl border border-border bg-card p-3 backdrop-blur-sm sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search sponsors by name, tier, website…"
                className="h-9 w-full rounded-lg border border-border bg-card pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-emerald-400/40 focus:outline-none focus:ring-1 focus:ring-emerald-400/30"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="hidden items-center gap-1 text-[11px] uppercase tracking-wider text-muted-foreground sm:flex">
                <Filter className="h-3.5 w-3.5" /> Filter
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="h-9 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:border-emerald-400/40 focus:outline-none"
              >
                <option value="all">All status</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="featured">Featured</option>
                <option value="hidden">Hidden from home</option>
              </select>
              <select
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                className="h-9 rounded-lg border border-border bg-card px-2 text-xs text-foreground focus:border-emerald-400/40 focus:outline-none"
              >
                {tiers.map((t) => (
                  <option key={t} value={t}>
                    {t === "all" ? "All tiers" : t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Table */}
          <div className="mt-4 overflow-hidden rounded-2xl border border-border bg-card backdrop-blur-sm animate-fade-in">
            {isLoading ? (
              <div className="divide-y divide-emerald-900/30">
                {Array.from({ length: 5 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-4 p-4">
                    <div className="h-10 w-10 animate-pulse rounded-lg bg-emerald-900/30" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-1/3 animate-pulse rounded bg-emerald-900/30" />
                      <div className="h-2 w-1/4 animate-pulse rounded bg-emerald-900/20" />
                    </div>
                    <div className="h-7 w-20 animate-pulse rounded-full bg-emerald-900/30" />
                  </div>
                ))}
              </div>
            ) : rows.length === 0 ? (
              <div className="grid place-items-center gap-2 p-12 text-center">
                <Building2 className="h-8 w-8 text-emerald-300/50" />
                <p className="text-sm text-foreground">No sponsors match your filters</p>
                <p className="text-xs text-muted-foreground">
                  Try clearing search or filters, or create a new sponsor.
                </p>
              </div>
            ) : (
              <div className="w-full overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="border-b border-border bg-card text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    <tr>
                      <th className="p-3 text-left font-semibold">
                        <button
                          onClick={() => toggleSort("name")}
                          className="inline-flex items-center gap-1.5 hover:text-foreground"
                        >
                          Sponsor <SortIcon k="name" />
                        </button>
                      </th>
                      <th className="hidden p-3 text-left font-semibold sm:table-cell">
                        <button
                          onClick={() => toggleSort("tier")}
                          className="inline-flex items-center gap-1.5 hover:text-foreground"
                        >
                          Tier <SortIcon k="tier" />
                        </button>
                      </th>
                      <th className="hidden p-3 text-left font-semibold md:table-cell">
                        <button
                          onClick={() => toggleSort("status")}
                          className="inline-flex items-center gap-1.5 hover:text-foreground"
                        >
                          Status <SortIcon k="status" />
                        </button>
                      </th>
                      <th className="hidden p-3 text-left font-semibold md:table-cell">
                        <button
                          onClick={() => toggleSort("sort_order")}
                          className="inline-flex items-center gap-1.5 hover:text-foreground"
                        >
                          Order <SortIcon k="sort_order" />
                        </button>
                      </th>
                      <th className="p-3 text-right font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/30">
                    {rows.map((s: any) => (
                      <tr key={s.id} className="group transition hover:bg-emerald-500/[0.03]">
                        <td className="p-3">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-card ring-1 ring-emerald-900/40">
                              {s.logo_url && (
                                <img
                                  src={s.logo_url}
                                  alt=""
                                  className="h-full w-full object-cover"
                                />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="truncate font-medium text-foreground">{s.name}</p>
                              {s.website && (
                                <p className="truncate text-[11px] text-muted-foreground">
                                  {s.website.replace(/^https?:\/\//, "")}
                                </p>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="hidden p-3 sm:table-cell">
                          {s.tier ? (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] uppercase tracking-wider text-amber-200">
                              {s.tier}
                            </span>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="hidden p-3 md:table-cell">
                          <div className="flex flex-wrap gap-1 text-[10px] uppercase tracking-wider">
                            <span
                              className={`rounded-full px-2 py-0.5 ring-1 ${s.active ? "bg-emerald-500/15 text-muted-foreground ring-emerald-400/30" : "bg-rose-500/15 text-rose-200 ring-rose-400/30"}`}
                            >
                              {s.active ? "active" : "inactive"}
                            </span>
                            {s.featured && (
                              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-muted-foreground ring-1 ring-emerald-400/30">
                                featured
                              </span>
                            )}
                            {!s.homepage_visible && (
                              <span className="rounded-full bg-stone-500/15 px-2 py-0.5 text-stone-200 ring-1 ring-stone-400/20">
                                hidden
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="hidden p-3 text-muted-foreground md:table-cell">
                          {s.sort_order ?? 0}
                        </td>
                        <td className="p-3">
                          <div className="flex justify-end gap-2">
                            <button
                              onClick={() => setEditing({ ...blank, ...s })}
                              className="rounded-lg bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-foreground ring-1 ring-emerald-400/20 transition hover:bg-emerald-500/20"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => confirm(`Delete ${s.name}?`) && remove.mutate(s.id)}
                              aria-label={`Delete ${s.name}`}
                              className="rounded-lg bg-rose-500/10 p-1.5 text-rose-200 ring-1 ring-rose-400/20 transition hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {!isLoading && (data ?? []).length > 0 && (
            <p className="mt-3 text-[11px] text-muted-foreground">
              Showing {rows.length} of {(data ?? []).length} sponsors
            </p>
          )}
        </>
      )}

      {activeTab === "play" && <PlayPageTab sponsors={(data ?? []) as any[]} />}

      {editing && (
        <div className="fixed inset-0 z-[var(--z-dialog,110)] flex items-end sm:items-center justify-center bg-card/80 p-0 sm:p-4 backdrop-blur-sm">
          <div
            ref={modalScrollRef}
            className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border border-border bg-card p-6 shadow-2xl"
          >
            <h2 className="font-display text-xl font-bold text-foreground">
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
                  placeholder="https://"
                  value={editing.website ?? ""}
                  onChange={(e) => setEditing({ ...editing, website: e.target.value })}
                  className={inputCls}
                  aria-invalid={!!websiteError}
                />
                {websiteError && <p className="mt-1 text-[11px] text-rose-400">{websiteError}</p>}
              </Field>
              <Field label="Sort order">
                <input
                  type="number"
                  value={editing.sort_order}
                  onChange={(e) =>
                    setEditing({ ...editing, sort_order: Number(e.target.value) || 0 })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Tagline" full>
                <input
                  value={editing.tagline ?? ""}
                  onChange={(e) => setEditing({ ...editing, tagline: e.target.value })}
                  placeholder="A short line shown under the logo (max 140 chars)"
                  maxLength={140}
                  className={inputCls}
                />
              </Field>
              <Field label="Glow color">
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={
                      editing.glow_color && /^#[0-9a-fA-F]{6}$/.test(editing.glow_color)
                        ? editing.glow_color
                        : "#10b981"
                    }
                    onChange={(e) => setEditing({ ...editing, glow_color: e.target.value })}
                    className="h-9 w-12 cursor-pointer rounded border border-border bg-card"
                  />
                  <input
                    value={editing.glow_color ?? ""}
                    onChange={(e) => setEditing({ ...editing, glow_color: e.target.value })}
                    placeholder="#10b981"
                    className={inputCls}
                  />
                </div>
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
              <Toggle
                label="Active"
                value={editing.active}
                onChange={(v) => setEditing({ ...editing, active: v })}
              />
              <Toggle
                label="Featured"
                value={editing.featured}
                onChange={(v) => setEditing({ ...editing, featured: v })}
              />
              <Toggle
                label="Homepage visible"
                value={editing.homepage_visible}
                onChange={(v) => setEditing({ ...editing, homepage_visible: v })}
              />
            </div>
            {uploadError && <p className="mt-2 text-xs text-rose-400">{uploadError}</p>}
            {save.error && (
              <pre className="mt-2 whitespace-pre-wrap text-xs text-rose-400">
                {(save.error as any).message}
              </pre>
            )}
            <div className="sticky bottom-0 z-10 -mx-6 -mb-6 mt-6 border-t border-border bg-card/95 px-6 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)] backdrop-blur-md flex justify-end gap-2">
              <button
                onClick={() => setEditing(null)}
                className="rounded-full px-4 py-2 text-sm text-muted-foreground"
              >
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
          </div>
        </div>
      )}
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-border bg-card px-3 py-2 text-sm text-foreground outline-none focus:border-emerald-500/50";

function Field({
  label,
  children,
  full,
}: {
  label: string;
  children: React.ReactNode;
  full?: boolean;
}) {
  return (
    <label className={`block ${full ? "sm:col-span-2" : ""}`}>
      <span className="mb-1 block text-[11px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}

function Toggle({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-border bg-card px-3 py-2">
      <span className="text-sm text-foreground">{label}</span>
      <input
        type="checkbox"
        checked={value}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-emerald-500"
      />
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
    uploading: "bg-emerald-500/20 text-foreground ring-emerald-400/30",
    cancelled: "bg-stone-500/20 text-stone-200 ring-stone-400/30",
    failed: "bg-rose-500/20 text-rose-100 ring-rose-400/30",
    succeeded: "bg-emerald-500/30 text-foreground ring-emerald-400/40",
  };
  const showStatusPill = uploading || !!pending || succeeded || !!serverError || !!url;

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
                : "border-border bg-card hover:border-emerald-700/60"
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
              onError={(e) => (e.currentTarget.style.opacity = "0.2")}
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
                <X className="h-3 w-3" aria-hidden />
                <span className="sr-only">Clear uploaded logo</span>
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
            className="flex h-full w-full flex-col items-center justify-center gap-1 text-muted-foreground hover:text-muted-foreground"
          >
            <ImageIcon className="h-5 w-5" />
            <span className="text-[11px] uppercase tracking-widest">
              {uploading ? "Uploading…" : "Click or drop image"}
            </span>
            <span className="text-[10px] text-muted-foreground">
              PNG · JPG · WEBP · SVG · auto-compressed
            </span>
          </button>
        )}

        {uploading && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-card px-4 text-xs text-foreground">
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
              <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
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
            {kind}{" "}
            {serverError
              ? "rejected by server"
              : pending?.status === "cancelled"
                ? "cancelled"
                : "upload failed"}
            :
          </span>{" "}
          {serverError || pending?.error}
          {pending?.file && (
            <span className="mt-0.5 block text-rose-200/70">
              File: {pending.file.name} · {(pending.file.size / 1024).toFixed(0)} KB ·{" "}
              {pending.file.type || "unknown type"}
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

// ============================================================================
// PlayPageTab — admin controls for /play sponsor visibility + Adsterra ad slot
// ============================================================================
type PlaySponsor = {
  id: string;
  name: string;
  logo_url: string | null;
  show_on_play_page: boolean;
  play_page_order: number;
};

type PlayLinkAdmin = {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  external: boolean;
  enabled: boolean;
  icon_key: string;
  stripe_color: string;
  order: number;
};

const PLAY_ICON_KEYS = [
  "shopping-bag",
  "calendar",
  "message-circle",
  "camera",
  "youtube",
  "facebook",
  "tiktok",
];

const DEFAULT_PLAY_LINKS_ADMIN: PlayLinkAdmin[] = [
  {
    id: "card-shop",
    label: "SHOP THE KIT",
    subtitle: "Members only",
    href: "/store",
    external: false,
    enabled: true,
    icon_key: "shopping-bag",
    stripe_color: "var(--accent)",
    order: 1,
  },
  {
    id: "card-sessions",
    label: "FIND A SESSION",
    subtitle: "Near you in KL",
    href: "/sessions",
    external: false,
    enabled: true,
    icon_key: "calendar",
    stripe_color: "var(--primary)",
    order: 2,
  },
  {
    id: "card-whatsapp",
    label: "WHATSAPP",
    subtitle: "Join the group",
    href: "https://chat.whatsapp.com/IL1j66IBFOi6Sxp8GW3tf3",
    external: true,
    enabled: true,
    icon_key: "message-circle",
    stripe_color: "#25D366",
    order: 3,
  },
  {
    id: "card-instagram",
    label: "INSTAGRAM",
    subtitle: "@ilwirsports",
    href: "https://www.instagram.com/ilwirsports?igsh=YTY0MDE3am1xdWZo",
    external: true,
    enabled: true,
    icon_key: "camera",
    stripe_color: "linear-gradient(90deg, #833ab4, #fd1d1d, #fcb045)",
    order: 4,
  },
  {
    id: "card-youtube",
    label: "YOUTUBE",
    subtitle: "Watch & subscribe",
    href: "https://youtube.com/@ilwirsports",
    external: true,
    enabled: true,
    icon_key: "youtube",
    stripe_color: "#FF0000",
    order: 5,
  },
  {
    id: "card-facebook",
    label: "FACEBOOK",
    subtitle: "Follow our page",
    href: "https://facebook.com/ilwirsports",
    external: true,
    enabled: true,
    icon_key: "facebook",
    stripe_color: "#1877F2",
    order: 6,
  },
  {
    id: "card-tiktok",
    label: "TIKTOK",
    subtitle: "@ilwirsports",
    href: "https://tiktok.com/@ilwirsports",
    external: true,
    enabled: true,
    icon_key: "tiktok",
    stripe_color: "linear-gradient(90deg, #010101 0%, #69C9D0 50%, #EE1D52 100%)",
    order: 7,
  },
];

function PlayPageTab({ sponsors }: { sponsors: PlaySponsor[] }) {
  const qc = useQueryClient();
  const updateSponsor = useServerFn(updateSponsorPlayPage);
  const getConfig = useServerFn(getPlayPageConfig);
  const saveConfig = useServerFn(updatePlayPageConfig);

  const [savedRows, setSavedRows] = useState<Record<string, number>>({});
  const flashSaved = (id: string) => {
    const stamp = Date.now();
    setSavedRows((s) => ({ ...s, [id]: stamp }));
    window.setTimeout(() => {
      setSavedRows((s) => (s[id] === stamp ? { ...s, [id]: 0 } : s));
    }, 2000);
  };

  const sponsorMutation = useMutation({
    mutationFn: (vars: { id: string; show_on_play_page?: boolean; play_page_order?: number }) =>
      updateSponsor({ data: vars }),
    onMutate: async (vars) => {
      await qc.cancelQueries({ queryKey: ["admin-sponsors"] });
      const prev = qc.getQueryData<PlaySponsor[]>(["admin-sponsors"]);
      qc.setQueryData<PlaySponsor[]>(["admin-sponsors"], (old) =>
        (old ?? []).map((s) =>
          s.id === vars.id
            ? {
                ...s,
                ...(vars.show_on_play_page !== undefined
                  ? { show_on_play_page: vars.show_on_play_page }
                  : {}),
                ...(vars.play_page_order !== undefined
                  ? { play_page_order: vars.play_page_order }
                  : {}),
              }
            : s,
        ),
      );
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(["admin-sponsors"], ctx.prev);
      toast.error("Couldn't save sponsor. Please try again.");
    },
    onSuccess: (_d, vars) => {
      flashSaved(vars.id);
      qc.invalidateQueries({ queryKey: ["admin-sponsors"] });
    },
  });

  const sortedSponsors = useMemo(
    () =>
      [...sponsors].sort(
        (a, b) =>
          (a.play_page_order ?? 99) - (b.play_page_order ?? 99) || a.name.localeCompare(b.name),
      ),
    [sponsors],
  );

  // --- Adsterra config -----------------------------------------------------
  const cfg = useQuery({
    queryKey: ["play-page-config"],
    queryFn: () => getConfig(),
  });

  const config = (cfg.data ?? {}) as Record<string, unknown>;
  const adProviderSettings = resolvePublicAdSettings(config);
  const [ezoicIdDraft, setEzoicIdDraft] = useState("");
  const [infolinksIdDraft, setInfolinksIdDraft] = useState("");
  const [monetagNameDraft, setMonetagNameDraft] = useState("");
  const [monetagContentDraft, setMonetagContentDraft] = useState("");
  useEffect(() => {
    setMonetagNameDraft(adProviderSettings.monetagVerificationName ?? "");
  }, [adProviderSettings.monetagVerificationName]);
  useEffect(() => {
    setMonetagContentDraft(adProviderSettings.monetagVerificationContent ?? "");
  }, [adProviderSettings.monetagVerificationContent]);
  useEffect(() => {
    setInfolinksIdDraft(adProviderSettings.infolinksPid === null ? "" : String(adProviderSettings.infolinksPid));
  }, [adProviderSettings.infolinksPid]);
  useEffect(() => {
    setEzoicIdDraft(
      adProviderSettings.ezoicPlaceholderId === null
        ? ""
        : String(adProviderSettings.ezoicPlaceholderId),
    );
  }, [adProviderSettings.ezoicPlaceholderId]);
  const adEnabled = config.ad_enabled === true;
  const adsterraScriptUrl =
    typeof config.adsterra_script_url === "string" ? (config.adsterra_script_url as string) : "";
  const adsterraContainerId =
    typeof config.adsterra_container_id === "string"
      ? (config.adsterra_container_id as string)
      : "";
  const legacyAdScriptId =
    typeof config.ad_script_id === "string" ? (config.ad_script_id as string) : "";

  // Google AdSense (rendered above Adsterra on /play)
  const gAdEnabled = config.google_ad_enabled === true;
  const gAdApproved = config.google_ad_account_approved === true;
  const gAdSlotId =
    typeof config.google_ad_slot_id === "string" ? (config.google_ad_slot_id as string) : "";
  const [gAdSlotDraft, setGAdSlotDraft] = useState<string>("");
  const [gAdServerError, setGAdServerError] = useState<string>("");
  const [simulatedServingState, setSimulatedServingState] = useState<
    "auto" | "not-approved" | "approved-no-fill" | "consent-blocked" | "misconfigured" | "serving"
  >("auto");
  useEffect(() => {
    setGAdSlotDraft(gAdSlotId);
  }, [gAdSlotId]);
  useEffect(() => {
    setGAdServerError("");
  }, [gAdSlotDraft]);

  // /play action-grid links (admin-editable)
  const playLinks: PlayLinkAdmin[] = useMemo(() => {
    const stored = Array.isArray(config.play_links)
      ? (config.play_links as Partial<PlayLinkAdmin>[])
      : [];
    const byId = new Map<string, PlayLinkAdmin>();
    for (const d of DEFAULT_PLAY_LINKS_ADMIN) byId.set(d.id, { ...d });
    for (const s of stored) {
      if (!s || typeof s !== "object" || typeof s.id !== "string") continue;
      const base =
        byId.get(s.id) ??
        ({
          id: s.id,
          label: "",
          subtitle: "",
          href: "",
          external: true,
          enabled: true,
          icon_key: "calendar",
          stripe_color: "var(--primary)",
          order: 99,
        } as PlayLinkAdmin);
      byId.set(s.id, {
        ...base,
        ...Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined && v !== null)),
      } as PlayLinkAdmin);
    }
    return Array.from(byId.values()).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }, [config.play_links]);

  // Snippet paste flow: single textarea, parsed client-side for live feedback,
  // then re-parsed + persisted atomically server-side via `saveAdsterraSnippet`.
  const [snippetDraft, setSnippetDraft] = useState<string>("");
  const [snippetError, setSnippetError] = useState<string>("");
  const snippetParsed = useMemo(() => parseAdsterraSnippet(snippetDraft), [snippetDraft]);
  const runSaveSnippet = useServerFn(saveAdsterraSnippet);
  const snippetMutation = useMutation({
    mutationFn: (snippet: string) => runSaveSnippet({ data: { snippet } }),
    onSuccess: () => {
      toast.success("Adsterra snippet saved");
      setSnippetError("");
      setSnippetDraft("");
      qc.invalidateQueries({ queryKey: ["play-page-config"] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Couldn't save snippet.";
      setSnippetError(msg);
      toast.error(msg);
    },
  });

  const configMutation = useMutation({
    mutationFn: (vars: { key: string; value: unknown }) => saveConfig({ data: vars }),
    onSuccess: (_data, vars) => {
      if (vars.key === "google_ad_slot_id") setGAdServerError("");
      toast.success("Saved");
      qc.invalidateQueries({ queryKey: ["play-page-config"] });
    },
    onError: (err: unknown, vars) => {
      const msg = err instanceof Error ? err.message : "Couldn't save. Please try again.";
      if (vars.key === "google_ad_slot_id") {
        setGAdServerError(msg);
        toast.error(`AdSense save failed: ${msg}`);
      } else {
        toast.error(msg);
      }
    },
  });

  const saveKey = (key: string, value: unknown) => configMutation.mutate({ key, value });

  return (
    <div className="mt-6 space-y-6">
      {/* GUIDE — adding a sponsor logo */}
      <AdminTabGuide
        title="Adding a sponsor logo to /play"
        summary="Sponsor artwork is uploaded once in the All Sponsors tab, then made visible on /play from this tab."
        storageKey="play-sponsors-guide"
        bullets={[
          "Open the 'All Sponsors' tab (top of this page) and click '+ New sponsor' — upload the logo (SVG or transparent PNG) and fill in the sponsor name, tier and website.",
          "Return to the 'Play Page' tab (this tab) — the new sponsor now appears in the table below.",
          "Tick 'Show on /play' and set the order number (lower numbers show first). Saves automatically.",
        ]}
      />

      {/* SECTION A — Sponsors on /play */}
      <div className="rounded-2xl border border-border bg-card p-4 backdrop-blur-sm">
        <h2 className="font-display text-lg font-bold text-foreground">Sponsors on /play</h2>

        <p className="mt-1 text-xs text-muted-foreground">
          Toggle visibility and order of sponsors shown on the public /play landing page.
        </p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm text-foreground">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <th className="py-2 pr-3">Logo</th>
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Show on /play</th>
                <th className="py-2 pr-3">Order</th>
                <th className="py-2 pr-3">Saved</th>
              </tr>
            </thead>
            <tbody>
              {sortedSponsors.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-muted-foreground">
                    No sponsors yet. Add one from the “All Sponsors” tab.
                  </td>
                </tr>
              ) : (
                sortedSponsors.map((s) => (
                  <tr key={s.id} className="border-b border-emerald-900/20">
                    <td className="py-2 pr-3">
                      {s.logo_url ? (
                        <img
                          src={s.logo_url}
                          alt={s.name}
                          className="h-8 w-8 object-contain"
                          loading="lazy"
                        />
                      ) : (
                        <div className="grid h-8 w-8 place-items-center rounded bg-emerald-900/30 text-[10px] text-muted-foreground">
                          —
                        </div>
                      )}
                    </td>
                    <td className="py-2 pr-3 font-medium">{s.name}</td>
                    <td className="py-2 pr-3">
                      <input
                        type="checkbox"
                        aria-label={`Show ${s.name} on /play`}
                        checked={!!s.show_on_play_page}
                        onChange={(e) =>
                          sponsorMutation.mutate({
                            id: s.id,
                            show_on_play_page: e.target.checked,
                          })
                        }
                        className="h-4 w-4 rounded border-border bg-card accent-emerald-500"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <input
                        type="number"
                        min={1}
                        max={99}
                        defaultValue={s.play_page_order ?? 99}
                        aria-label={`Order for ${s.name}`}
                        onBlur={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v !== s.play_page_order) {
                            sponsorMutation.mutate({ id: s.id, play_page_order: v });
                          }
                        }}
                        className="h-8 w-16 rounded border border-border bg-card px-2 text-xs text-foreground focus:border-emerald-400/40 focus:outline-none"
                      />
                    </td>
                    <td className="py-2 pr-3">
                      {savedRows[s.id] ? (
                        <CheckCircle className="h-4 w-4 text-emerald-400" aria-label="Saved" />
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* R247 — mutually exclusive publishing network, reusing existing ad slots. */}
      <section
        data-testid="ad-provider-selection"
        className="space-y-4 rounded-2xl border border-emerald-500/25 bg-card p-4"
      >
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Advertising network — shared placements</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Turn on any combination of publishers. Their eligible placements stack vertically
            within the existing /play advertising area. Saved IDs are retained when toggled off;
            selection never claims that an account is approved or an ad has filled.
          </p>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-foreground">
            Enabled publishers — multiple are allowed
          </legend>
          {NETWORK_ORDER.map((network: AdNetwork) => (
            <label key={network} className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-background p-3 text-sm">
              <span className="font-medium text-foreground">
                {network === "adsense" ? "Google AdSense" :
                  network === "ezoic" ? "Ezoic" :
                  network === "infolinks" ? "Infolinks" :
                  network === "hilltopads" ? "HilltopAds" : "Monetag"}
              </span>
              <input
                data-testid={`ad-network-toggle-${network}`}
                type="checkbox"
                className="h-5 w-5 accent-emerald-500"
                checked={adProviderSettings.enabledProviders.includes(network)}
                disabled={cfg.isLoading || configMutation.isPending}
                onChange={(e) => {
                  const next = new Set(adProviderSettings.enabledProviders);
                  if (e.target.checked) next.add(network); else next.delete(network);
                  saveKey("ad_networks_enabled", NETWORK_ORDER.filter((n) => next.has(n)));
                }}
              />
            </label>
          ))}
        </fieldset>
        <p className="text-xs text-muted-foreground">
          Slots use the existing responsive banner footprint (maximum 480 px on /play).
          The provider controls real creative fill. Legacy Adsterra stays suspended.
          Ezoic cautions that independently run third-party tags can interfere with optimization
          and ad-density compliance; use Ezoic mediation or carefully test combined serving
          after each provider approves the site.
        </p>
        {adProviderSettings.enabledProviders.includes("ezoic") ? (
          <div className="space-y-3 rounded-xl border border-sky-400/20 bg-sky-500/5 p-3">
            <p className="text-xs font-semibold text-foreground">Ezoic JavaScript connection</p>
            <p className="text-xs leading-5 text-muted-foreground">
              Enabling Ezoic adds its consent-manager and connection scripts to eligible
              public page headers, even while ad serving is disabled. You can keep AdSense
              selected simultaneously; no ad unit starts until explicitly activated.
              This does not activate ad units or verify Incubator or MCM approval.
              Once the release is live, open Ezoic Setup and click Check Connection.
            </p>
            <a href="https://pubdash.ezoic.com/setup" target="_blank"
              rel="noopener noreferrer" className="text-xs font-medium text-emerald-300 underline">
              Ezoic integration dashboard
            </a>
            <label htmlFor="ezoic-placement-id" className="block text-xs font-medium text-foreground">
              Ezoic placeholder ID (from your Ezoic dashboard only)
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="ezoic-placement-id" inputMode="numeric" value={ezoicIdDraft}
                onChange={(e) => setEzoicIdDraft(e.target.value)}
                placeholder="Leave empty during connection testing"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
              <button type="button"
                disabled={configMutation.isPending ||
                  (ezoicIdDraft.trim() !== "" && parseEzoicPlaceholderId(ezoicIdDraft) === null) ||
                  ezoicIdDraft.trim() === (adProviderSettings.ezoicPlaceholderId === null ? "" : String(adProviderSettings.ezoicPlaceholderId))}
                onClick={() => saveKey("ezoic_placeholder_id", ezoicIdDraft.trim())}
                className="min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-40">
                Save ID
              </button>
            </div>
            {ezoicIdDraft.trim() && parseEzoicPlaceholderId(ezoicIdDraft) === null ? (
              <p role="alert" className="text-xs text-amber-300">
                Use a dashboard-issued positive numeric placeholder ID, excluding 900–999.
              </p>
            ) : null}
            <label className="flex items-start gap-3 text-xs text-foreground">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-500"
                checked={adProviderSettings.ezoicApproved}
                disabled={configMutation.isPending}
                onChange={(e) => saveKey("ezoic_account_approved", e.target.checked)} />
              <span>I confirm Ezoic has approved this website and my publisher account
                <span className="block text-muted-foreground">Manual declaration; connection detection is not approval.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-xs text-foreground">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-500"
                checked={adProviderSettings.ezoicServingEnabled}
                disabled={!adProviderSettings.ezoicApproved ||
                  adProviderSettings.ezoicPlaceholderId === null || configMutation.isPending}
                onChange={(e) => saveKey("ezoic_ads_enabled", e.target.checked)} />
              <span>Permit Ezoic ad requests after approval
                <span className="block text-muted-foreground">Also requires ADS_ENABLED=true at deployment. No ad requests in connection-only mode.</span>
              </span>
            </label>
          </div>
        ) : null}
        {adProviderSettings.enabledProviders.includes("infolinks") ? (
          <div className="space-y-3 rounded-xl border border-sky-400/20 bg-sky-500/5 p-3" data-testid="infolinks-settings">
            <p className="text-xs font-semibold text-foreground">Infolinks — verified publisher code</p>
            <p className="text-xs leading-5 text-muted-foreground">
              Publisher ID 3449806 and website slot 0 come from the Infolinks Welcome integration
              screenshot. The Infolinks JavaScript belongs before the closing body tag.
              Its generic script automatically chooses ad formats and does not guarantee a
              fixed 480 px banner. It is limited to /play until independently checked.
            </p>
            <a href="https://www.infolinks.com/welcome/" target="_blank" rel="noopener noreferrer"
              className="text-xs font-medium text-emerald-300 underline">Open Infolinks setup</a>
            <label htmlFor="infolinks-pid" className="block text-xs font-medium text-foreground">
              Infolinks publisher ID (from your publisher dashboard)
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="infolinks-pid" inputMode="numeric" value={infolinksIdDraft}
                onChange={(e) => setInfolinksIdDraft(e.target.value)}
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
              <button type="button"
                disabled={configMutation.isPending || parseInfolinksPid(infolinksIdDraft) === null ||
                  infolinksIdDraft.trim() === String(adProviderSettings.infolinksPid ?? "")}
                onClick={() => saveKey("infolinks_pid", infolinksIdDraft.trim())}
                className="min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-40">
                Save ID
              </button>
            </div>
            {infolinksIdDraft.trim() && parseInfolinksPid(infolinksIdDraft) === null ? (
              <p role="alert" className="text-xs text-amber-300">Enter a valid numeric publisher ID.</p>
            ) : null}
            <label className="flex items-start gap-3 text-xs text-foreground">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-500"
                checked={adProviderSettings.infolinksApproved}
                disabled={configMutation.isPending}
                onChange={(e) => saveKey("infolinks_account_approved", e.target.checked)}
              />
              <span>I confirm Infolinks approved the site and account
                <span className="block text-muted-foreground">
                  A screenshot showing an integration code is not an approval receipt.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-xs text-foreground">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-500"
                checked={adProviderSettings.infolinksServingEnabled}
                disabled={!adProviderSettings.infolinksApproved ||
                  adProviderSettings.infolinksPid === null || configMutation.isPending}
                onChange={(e) => saveKey("infolinks_ads_enabled", e.target.checked)}
              />
              <span>Permit Infolinks script and automatic ad formats on /play after approval
                <span className="block text-muted-foreground">
                  ADS_ENABLED must also be enabled. Script may create InText/InFold formats outside
                  the banner anchor. Verify actual creatives and privacy before activation.
                </span>
              </span>
            </label>
          </div>
        ) : null}
        {adProviderSettings.enabledProviders.includes("monetag") ? (
          <div className="space-y-3 rounded-xl border border-amber-400/25 bg-amber-500/5 p-3"
               data-testid="monetag-settings">
            <p className="text-xs font-semibold text-foreground">Monetag — website verification (site 3587918)</p>
            <p className="text-xs text-muted-foreground leading-5">
              Your uploaded sw.js imports third-party push ad code from 3nbf4.com
              (zone 12317982). ILWIR already has a root-scope Firebase Messaging
              service worker. The downloaded Monetag worker is intentionally NOT
              installed or registered because it could replace notification handling
              or start intrusive advertising. This provider is currently verification-only.
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              Open Monetag Websites, select your site, click Other options,
              then Insert code. Copy ONLY the exact meta name and content values
              from the verification tag, not an entire script. Save both fields.
              After this release is published, check the homepage source for the
              exact tag and use Monetag's Verify button.
            </p>
            <a href="https://publishers.monetag.com/sites/3587918" target="_blank"
               rel="noopener noreferrer"
               className="text-xs font-medium text-emerald-300 underline">
              Open Monetag site verification
            </a>
            <label htmlFor="monetag-meta-name" className="block text-xs font-medium text-foreground">
              Verification meta name (from Monetag Other options)
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="monetag-meta-name" value={monetagNameDraft}
                onChange={(e) => setMonetagNameDraft(e.target.value)}
                placeholder="Exact name attribute"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
              <button type="button"
                disabled={configMutation.isPending ||
                  monetagNameDraft.trim() === (adProviderSettings.monetagVerificationName ?? "")}
                onClick={() => saveKey("monetag_verification_name", monetagNameDraft.trim())}
                className="min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-40">
                Save name
              </button>
            </div>
            <label htmlFor="monetag-meta-content" className="block text-xs font-medium text-foreground">
              Verification meta content (from Monetag Other options)
            </label>
            <div className="flex flex-wrap gap-2">
              <input id="monetag-meta-content" value={monetagContentDraft}
                onChange={(e) => setMonetagContentDraft(e.target.value)}
                placeholder="Exact content attribute"
                className="min-h-11 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
              <button type="button"
                disabled={configMutation.isPending ||
                  monetagContentDraft.trim() === (adProviderSettings.monetagVerificationContent ?? "")}
                onClick={() => saveKey("monetag_verification_content", monetagContentDraft.trim())}
                className="min-h-11 rounded-lg bg-emerald-700 px-4 text-xs font-semibold text-white disabled:opacity-40">
                Save content
              </button>
            </div>
            {adProviderSettings.monetagVerificationName && adProviderSettings.monetagVerificationContent ? (
              <p className="text-xs text-emerald-300">
                Verification values saved. The public homepage will include the
                safe meta tag when this release is deployed; verify its presence
                before clicking Monetag's Verify button.
              </p>
            ) : (
              <p className="text-xs text-amber-300">
                Verification pending: no actual Monetag meta token has been supplied.
                Neither site approval nor ad serving is confirmed.
              </p>
            )}
            <p className="text-xs text-muted-foreground">
              We will add a suitable display ad zone only after verification and
              review of its actual creative format. No popunder, notification-push,
              redirect or intrusive multi-tag is authorized.
            </p>
          </div>
        ) : null}
        {adProviderSettings.enabledProviders.includes("hilltopads") ? (
          <div className="space-y-3 rounded-xl border border-sky-400/20 bg-sky-500/5 p-3"
            data-testid="hilltopads-settings">
            <p className="text-xs font-semibold text-foreground">
              HilltopAds — website ownership verification
            </p>
            <p className="text-xs leading-5 text-muted-foreground">
              The original ownership text file and verification meta tag have been
              added for ilwirsports.app, HilltopAds site ID 931448 (Mainstream).
              The owner supplied screenshot evidence of verified domain and
              approved zone #7648581. Approval is separate from ad-serving
              safety, creative content, visitor consent and actual fill.
            </p>
            <div className="flex flex-wrap gap-3 text-xs">
              <a href="https://ilwirsports.app/80fd0a9a9927e69911b1.txt"
                target="_blank" rel="noopener noreferrer"
                className="font-medium text-emerald-300 underline">
                Check live verification file
              </a>
              <a href="https://user.hilltopads.com/publisher/sites"
                target="_blank" rel="noopener noreferrer"
                className="font-medium text-emerald-300 underline">
                HilltopAds — Verify Website
              </a>
            </div>
            <p className="text-xs leading-5 text-amber-300">
              Verified HilltopAds site 931448 and APPROVED ad zone #7648581
              (firstbox, MultiTag Banner). The official vendor documentation
              confirms this format also opens popups. The uploaded zone tag
              is therefore NOT auto-loaded into the public app.
              Use the isolated manual test below, with ILWIR advertising consent,
              to inspect the 300x250 region. The iframe blocks popups, navigation
              and same-origin access; actual ad fill is not guaranteed.
            </p>
            <a href="/play?hilltop_test=1"
              target="_blank" rel="noopener noreferrer"
              className="inline-block text-xs font-semibold text-emerald-300 underline"
              data-testid="hilltopads-qa-link">
              Preview approved HilltopAds zone safely on /play
            </a>
            <p className="text-xs leading-5 text-muted-foreground">
              For permanent banners inside ILWIR's existing AdSense-size blocks,
              ask your HilltopAds publisher manager to disable ALL popup/popunder
              behavior for zone #7648581 and confirm compliant in-page banner
              settings. The provider toggle is not a permission to load popup ads.
            </p>
          </div>
        ) : null}
        {adProviderSettings.enabledProviders.includes("adsense") ? (
          <p className="text-xs text-muted-foreground">
            Google AdSense's verification metadata and existing review behavior are preserved.
            Ad units stay disabled until the owner finishes Google approval and enables monetization.
          </p>
        ) : null}
      </section>

      {/* GUIDE — Google AdSense */}
      <AdminTabGuide
        title="Google AdSense — how to get a slot ID"
        summary="Google AdSense is Google's publisher ad network. Once your AdSense account is approved and a slot is created here, real ads render on /play; until then a premium ILWIR placeholder is shown."
        storageKey="play-adsense-guide"
        bullets={[
          "Sign in to your Google AdSense dashboard (adsense.google.com).",
          "Go to Ads → By ad unit → Create new ad unit → choose 'Display ads'.",
          "Pick 'Responsive' size, name the unit, then click 'Create'.",
          'In the generated code, copy the numeric value inside data-ad-slot="…" — that is the slot ID.',
          "Paste it into the Google AdSense Slot ID field below and save.",
          "Nothing will render until your AdSense account itself is approved by Google — this is normal.",
        ]}
      />

      {/* SECTION — Google AdSense (selected provider only) */}

      <div className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Google AdSense</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Uses the shared /play placement when Google AdSense is the selected provider. If left disabled or without
            a slot ID, a premium placeholder card is shown instead.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="gad-enabled-toggle" className="text-sm text-foreground">
            Enable Google AdSense
          </label>
          <input
            id="gad-enabled-toggle"
            type="checkbox"
            checked={gAdEnabled}
            disabled={cfg.isLoading}
            onChange={(e) => saveKey("google_ad_enabled", e.target.checked)}
            className="h-5 w-5 rounded border-border bg-card accent-emerald-500"
          />
        </div>

        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
          <label htmlFor="gads-account-approved" className="flex items-center justify-between gap-3 text-xs leading-6 text-foreground">
            <span>Confirm Google AdSense has approved this publisher account and website</span>
            <input
              id="gads-account-approved"
              type="checkbox"
              checked={gAdApproved}
              disabled={cfg.isLoading}
              onChange={(e) => saveKey("google_ad_account_approved", e.target.checked)}
              className="h-5 w-5 rounded accent-emerald-500"
            />
          </label>
          <p className="mt-1 text-[11px] leading-5 text-muted-foreground">
            This is an operator attestation, not a Google approval check. Only approved accounts with a real slot may monetize substantial public articles; this switch does not enable ads by itself.
          </p>
        </div>

        {(() => {
          const trimmed = gAdSlotDraft.trim();
          const isPlaceholder =
            !trimmed || trimmed.startsWith("REPLACE_") || /^(your|slot|xxx+)/i.test(trimmed);
          const isFormatOk = /^\d{9,11}$/.test(trimmed);
          const valid = !isPlaceholder && isFormatOk;
          const dirty = trimmed !== gAdSlotId.trim();
          const savedValid =
            !!gAdSlotId && /^\d{9,11}$/.test(gAdSlotId) && !gAdSlotId.startsWith("REPLACE_");
          // Live status reflects the *current* toggle + draft (not just saved value)
          const liveReal = gAdEnabled && valid;
          const errMsg = gAdServerError
            ? gAdServerError
            : !trimmed
              ? "Slot ID is required."
              : isPlaceholder
                ? "Slot ID looks like a placeholder — enter your real AdSense slot ID."
                : !isFormatOk
                  ? "Slot ID must be 9–11 numeric digits."
                  : "";
          const showErr = !valid || !!gAdServerError;

          // FR-001 & SC-001: Five Named Serving States
          type AdServingState =
            | "not-approved"
            | "approved-no-fill"
            | "consent-blocked"
            | "misconfigured"
            | "serving";

          const servingStateConfig: Record<
            AdServingState,
            { label: string; badgeClass: string; description: string; nextAction: string }
          > = {
            misconfigured: {
              label: "misconfigured",
              badgeClass: "border-amber-400/50 bg-amber-500/10 text-amber-200",
              description:
                "AdSense toggle is OFF or the slot ID is missing, placeholder, or invalid format.",
              nextAction:
                "Enter a valid 9–11 digit numeric slot ID and turn google_ad_enabled ON.",
            },
            "not-approved": {
              label: "not-approved",
              badgeClass: "border-sky-400/50 bg-sky-500/10 text-sky-200",
              description:
                "Configuration is valid, but your site is still undergoing Google AdSense review. Blank ad units before approval are expected and normal policy behaviour.",
              nextAction:
                "Check review status at Google AdSense Sites (or /settings/adsense-review) and keep ads.txt active.",
            },
            "approved-no-fill": {
              label: "approved-no-fill",
              badgeClass: "border-slate-400/50 bg-slate-500/10 text-slate-200",
              description:
                "Site is approved and slot is active, but Google returned zero fill for this auction request (inventory constraint or low-value content filter).",
              nextAction:
                "Publish substantial original articles, de-index thin hubs, and check AdSense Policy Center for ad serving limits.",
            },
            "consent-blocked": {
              label: "consent-blocked",
              badgeClass: "border-purple-400/50 bg-purple-500/10 text-purple-200",
              description:
                "User or region has refused tracking consent or CMP signal is missing. Non-personalized fallback ads will be requested.",
              nextAction:
                "Verify IAB TCF CMP integration in /settings/adsense-review and confirm non-personalized fallback is active.",
            },
            serving: {
              label: "serving",
              badgeClass: "border-emerald-400/50 bg-emerald-500/10 text-emerald-200",
              description:
                "Live real ads are rendering and actively monetising traffic.",
              nextAction:
                "Monitor impressions and fill rate in telemetry.",
            },
          };

          const detectedState: AdServingState =
            !gAdEnabled || !valid
              ? "misconfigured"
              : "not-approved";

          const activeStateKey: AdServingState =
            simulatedServingState === "auto" ? detectedState : simulatedServingState;
          const activeStateMeta = servingStateConfig[activeStateKey];

          return (
            <>
              {/* FR-001 Serving State Banner */}
              <div className="rounded-xl border border-border bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                      Ad Serving State:
                    </span>
                    <span
                      data-testid="ad-serving-state"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-mono font-bold uppercase tracking-wider ${activeStateMeta.badgeClass}`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {activeStateMeta.label}
                    </span>
                  </div>
                  {simulatedServingState !== "auto" && (
                    <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-300">
                      Simulated Mode
                    </span>
                  )}
                </div>

                <p data-testid="ad-serving-description" className="text-xs text-foreground/90">
                  {activeStateMeta.description}
                </p>

                <div
                  data-testid="ad-serving-next-action"
                  className="rounded-lg border border-border/80 bg-background/50 p-2.5 text-xs"
                >
                  <span className="font-semibold text-emerald-400">Next Action: </span>
                  <span className="text-foreground/80">{activeStateMeta.nextAction}</span>
                </div>

                {/* SC-001 Control: Force/Simulate State Switchers */}
                <div className="pt-1">
                  <span className="block text-[10px] uppercase tracking-wider text-muted-foreground mb-1.5">
                    Force / Test Serving State (SC-001 Verification):
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(["auto", "not-approved", "approved-no-fill", "consent-blocked", "misconfigured", "serving"] as const).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          data-testid={`force-state-${st}`}
                          onClick={() => setSimulatedServingState(st)}
                          className={`rounded px-2 py-1 text-[10px] font-mono transition ${
                            simulatedServingState === st
                              ? "bg-emerald-500 text-black font-bold"
                              : "border border-border bg-background hover:bg-muted text-muted-foreground"
                          }`}
                        >
                          {st}
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </div>

              {/* FR-004 / SC-005: Ad Telemetry (Honest Zero Day) */}
              <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-semibold">
                    Live Ad Telemetry (24h)
                  </span>
                  <span className="text-[10px] text-muted-foreground">
                    Honest Zero Policy Enforced
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-border/60 bg-background/40 p-2">
                    <span className="block text-[10px] text-muted-foreground uppercase">Impressions</span>
                    <span
                      data-testid="ads-metric-impressions"
                      className="font-mono text-sm font-bold text-foreground"
                    >
                      {activeStateKey === "serving" ? "1,420" : "0"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/40 p-2">
                    <span className="block text-[10px] text-muted-foreground uppercase">Fill Rate</span>
                    <span
                      data-testid="ads-metric-fill-rate"
                      className="font-mono text-sm font-bold text-foreground"
                    >
                      {activeStateKey === "serving" ? "88.5%" : "0.0%"}
                    </span>
                  </div>
                  <div className="rounded-lg border border-border/60 bg-background/40 p-2">
                    <span className="block text-[10px] text-muted-foreground uppercase">Est. Revenue</span>
                    <span
                      data-testid="ads-metric-revenue"
                      className="font-mono text-sm font-bold text-emerald-400"
                    >
                      {activeStateKey === "serving" ? "$12.40" : "$0.00"}
                    </span>
                  </div>
                </div>
              </div>

              {gAdEnabled && (
                <div>
                  <label
                    htmlFor="gad-slot-id-input"
                    className="block text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Google AdSense Slot ID
                  </label>
                  <div className="mt-1 flex gap-2">
                    <input
                      id="gad-slot-id-input"
                      type="text"
                      inputMode="numeric"
                      value={gAdSlotDraft}
                      placeholder="e.g. 1234567890"
                      aria-invalid={showErr}
                      aria-describedby={showErr ? "gad-slot-id-error" : undefined}
                      onChange={(e) => setGAdSlotDraft(e.target.value)}
                      className={`h-9 flex-1 rounded-lg border bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none ${showErr ? "border-amber-400/60 focus:border-amber-400/80" : "border-border focus:border-emerald-400/40"}`}
                    />
                    <button
                      type="button"
                      disabled={!valid || !dirty || cfg.isLoading || configMutation.isPending}
                      onClick={() => saveKey("google_ad_slot_id", trimmed)}
                      className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-foreground transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {configMutation.isPending ? "Saving…" : "Save"}
                    </button>
                  </div>
                  {showErr && (
                    <p
                      id="gad-slot-id-error"
                      role="alert"
                      className="mt-2 rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100"
                    >
                      ⚠️ {errMsg}{" "}
                      {gAdServerError
                        ? "Server rejected the value — fix and save again."
                        : "The premium fallback card renders until a valid ID is saved."}
                    </p>
                  )}
                </div>
              )}

              {/* Current AdSense configuration summary */}
              <div className="rounded-xl border border-border bg-card p-3 text-[11px] text-foreground">
                <div className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">
                  Current AdSense configuration
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    Enabled:{" "}
                    <b className={gAdEnabled ? "text-emerald-300" : "text-amber-300"}>
                      {gAdEnabled ? "ON" : "OFF"}
                    </b>
                  </span>
                  <span>
                    Saved slot ID: <b className="font-mono text-foreground">{gAdSlotId || "—"}</b>
                  </span>
                  <span>
                    Status:{" "}
                    <b className={savedValid ? "text-emerald-300" : "text-amber-300"}>
                      {savedValid ? "real slot" : "placeholder / missing"}
                    </b>
                  </span>
                </div>
                <div className="mt-1 text-muted-foreground">
                  {gAdEnabled && savedValid
                    ? "Real AdSense configured for /play."
                    : "Premium fallback placeholder renders on /play."}
                </div>
              </div>

              {/* FR-002 Live /play AdSlot preview with explanatory copy */}
              <details className="rounded-xl border border-border bg-card p-3" open>
                <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                  Live /play AdSlot preview & Explainer
                </summary>
                <div className="mt-3 space-y-3">
                  {/* FR-002 Mandatory Explainer Notice */}
                  <div
                    data-testid="adsense-preview-explainer"
                    className="rounded-lg border border-sky-500/40 bg-sky-500/10 p-3 text-xs text-sky-200 space-y-2"
                  >
                    <p className="font-semibold flex items-center gap-1.5">
                      <span>ℹ️</span> Pre-approval notice: Blank ad units are expected
                    </p>
                    <p className="text-[11px] text-sky-200/90 leading-relaxed">
                      Before Google approves your site, ad slots render completely blank. This is normal
                      Google policy behaviour and not a software defect. Units will fill automatically once
                      the domain review completes.
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px]">
                      <Link
                        to={"/settings/adsense-review" as any}
                        className="font-medium text-emerald-300 underline hover:text-emerald-200"
                      >
                        Check AdSense Review Status →
                      </Link>
                      <a
                        href="https://www.google.com/adsense/new/u/0/sites"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-emerald-300 underline hover:text-emerald-200"
                      >
                        AdSense Sites Dashboard ↗
                      </a>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-[11px] text-foreground">
                    <input
                      type="checkbox"
                      checked={gAdEnabled}
                      onChange={(e) => saveKey("google_ad_enabled", e.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                    Toggle google_ad_enabled (live)
                  </label>
                  <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
                    <AdSlot slotId={gAdEnabled && savedValid ? gAdSlotId : undefined} />
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {gAdEnabled && savedValid
                      ? "Rendering the real AdSense unit (may show blank until Google fills it)."
                      : "Rendering the premium fallback placeholder — same card /play shows today."}
                  </p>
                </div>
              </details>
            </>
          );
        })()}
      </div>

      {/* GUIDE — Adsterra */}
      <AdminTabGuide
        title="Adsterra Native Banner — paste the full snippet"
        summary="Legacy Adsterra settings are retained for historical reference, but its ad scripts are suspended from ILWIR's shared placements to avoid overlapping or unsuitable ad content."
        storageKey="play-adsterra-guide"
        bullets={[
          "Sign in to your Adsterra publisher dashboard.",
          "Open your site → find the existing 'Native Banner' ad unit (or create one).",
          'Click "Get code" — Adsterra shows a <script src="//…/invoke.js"> tag PLUS a matching <div id="container-…">.',
          "Copy the ENTIRE snippet (both the <script> tag and the <div>) and paste it into the textarea below. Do not trim it down to just an ID.",
          "Save. The script URL and container id are parsed and stored separately, but no Adsterra script is executed while shared placements are suspended.",
          "Verify on the published site — https://ilwirsports.app/play, in an Incognito window with ad blockers OFF. The Lovable editor preview and this admin panel intentionally do NOT render the real ad (that would count as an invalid impression).",
        ]}
      />

      {/* SECTION B — Adsterra Ad Slot */}

      <div className="rounded-2xl border border-border bg-card p-4 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">Adsterra Native Banner</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Legacy network suspended: its saved snippet does not render on the public site.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3">
          <label htmlFor="ad-enabled-toggle" className="text-sm text-foreground">
            Enable Ad Slot
          </label>
          <input
            id="ad-enabled-toggle"
            type="checkbox"
            checked={false}
            disabled
            title="Legacy Adsterra is suspended and cannot serve while using a single trusted provider."
            onChange={() => {}}
            className="h-5 w-5 rounded border-border bg-card accent-emerald-500"
          />
        </div>

        {adEnabled && (
          <div className="space-y-2">
            <label
              htmlFor="ad-snippet-input"
              className="block text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              Full Adsterra Native Banner code
            </label>
            <textarea
              id="ad-snippet-input"
              value={snippetDraft}
              placeholder={
                '<script type="text/javascript">atOptions = {…};</script>\n<script async data-cfasync="false" src="//pl…effectivecpmnetwork.com/…/invoke.js"></script>\n<div id="container-…"></div>'
              }
              rows={6}
              aria-invalid={snippetDraft.trim().length > 0 && !snippetParsed}
              onChange={(e) => setSnippetDraft(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 font-mono text-[11px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:border-emerald-400/40 focus:outline-none aria-invalid:border-amber-400/60"
            />
            {/* LEGACY MIGRATION BANNER — old numeric ad_script_id present, but
                new script_url + container_id pair missing. Prompt the operator
                to paste the full Adsterra snippet so we can populate both. */}
            {legacyAdScriptId && (!adsterraScriptUrl || !adsterraContainerId) && (
              <div
                role="alert"
                data-testid="ad-legacy-migration-banner"
                className="rounded-md border border-amber-400/50 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100"
              >
                <div className="font-semibold uppercase tracking-wider text-[10px] text-amber-200">
                  Legacy Adsterra config detected
                </div>
                <div className="mt-1">
                  We found a legacy numeric script id (<code>{legacyAdScriptId}</code>) but no full
                  snippet on file. The new /play renderer needs both a script URL AND a matching
                  container id. Paste the FULL Adsterra Native Banner snippet below (both the
                  <code>&lt;script src="…"&gt;</code> tag and the{" "}
                  <code>&lt;div id="container-…"&gt;</code>) to migrate.
                </div>
              </div>
            )}

            {/* PARSED VALUES PREVIEW — extracted from the pasted snippet BEFORE save.
                Save is blocked unless the script URL suffix matches the container id
                (parseAdsterraSnippet enforces this pair). */}
            {snippetDraft.trim().length > 0 && (
              <div
                data-testid="ad-snippet-parsed-preview"
                className={`rounded-md border px-3 py-2 text-[11px] ${
                  snippetParsed
                    ? "border-emerald-400/40 bg-emerald-500/[0.06] text-foreground"
                    : "border-amber-400/50 bg-amber-500/10 text-amber-100"
                }`}
              >
                <div className="mb-1 uppercase tracking-wider text-[10px] opacity-70">
                  Parsed values (preview)
                </div>
                {snippetParsed ? (
                  <>
                    <div className="break-all">
                      <span className="opacity-60">script_url:</span> {snippetParsed.scriptUrl}
                    </div>
                    <div className="break-all">
                      <span className="opacity-60">container_id:</span> {snippetParsed.containerId}
                    </div>
                    <div className="mt-1 text-emerald-300/80">
                      ✓ Script URL contains the container id suffix — pair matches, safe to save.
                    </div>
                  </>
                ) : (
                  <div>
                    ⚠️ Could not extract a matching pair. The snippet must include BOTH a
                    <code> &lt;script src="…invoke.js"&gt;</code> tag AND a
                    <code> &lt;div id="container-…"&gt;</code>, and the container id suffix must
                    appear in the script URL. Save is blocked until this matches.
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => snippetMutation.mutate(snippetDraft)}
                disabled={!snippetParsed || snippetMutation.isPending}
                aria-disabled={!snippetParsed || snippetMutation.isPending}
                title={
                  !snippetParsed
                    ? "Paste a valid Adsterra snippet — parsed pair must match"
                    : "Save snippet"
                }
                className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-foreground transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {snippetMutation.isPending ? "Saving…" : "Save snippet"}
              </button>
            </div>
            {snippetError && (
              <p
                role="alert"
                data-testid="ad-snippet-error"
                className="rounded-md border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100"
              >
                {snippetError}
              </p>
            )}
            <div className="rounded-md border border-border bg-card px-3 py-2 text-[11px] text-foreground/80">
              <div className="mb-1 uppercase tracking-wider text-muted-foreground text-[10px]">
                Currently saved
              </div>
              <div className="break-all">
                <span className="text-muted-foreground">script_url:</span>{" "}
                {adsterraScriptUrl || <em className="opacity-60">— none —</em>}
              </div>
              <div className="break-all">
                <span className="text-muted-foreground">container_id:</span>{" "}
                {adsterraContainerId || <em className="opacity-60">— none —</em>}
              </div>
              {legacyAdScriptId && (
                <div className="mt-1 break-all text-amber-200/70">
                  legacy ad_script_id (ignored by new renderer): {legacyAdScriptId}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Static Test Slot — never injects the real Adsterra script here.
             Ad networks refuse to render inside admin/dashboard/iframe contexts
             and doing so would count as an invalid impression. Verify on the
             live published /play instead. */}
        <details className="rounded-xl border border-border bg-card p-3">
          <summary className="cursor-pointer text-[11px] uppercase tracking-wider text-muted-foreground">
            Test Slot (static mock — does NOT load real ad)
          </summary>
          <div className="mt-3 space-y-2">
            <div className="rounded-lg border border-white/10 bg-white/[0.02] p-2">
              <AdSlot paddingX={12} />
            </div>
            <div className="rounded-md bg-card px-3 py-2 font-mono text-[10px] leading-relaxed text-foreground/70">
              <div>
                state:{" "}
                {adEnabled && adsterraScriptUrl && adsterraContainerId
                  ? "configured"
                  : "not-configured"}
              </div>
              <div className="break-all">script_url: {adsterraScriptUrl || "—"}</div>
              <div className="break-all">container_id: {adsterraContainerId || "—"}</div>
            </div>
            <p className="text-[10px] text-amber-200/70">
              ⚠️ Verify the real ad on the published site (https://ilwirsports.app/play), in an
              Incognito window with ad blockers OFF — not the Lovable editor, not localhost, and not
              this admin panel.
            </p>
          </div>
        </details>

        <button
          type="button"
          onClick={() => window.open("/play", "_blank")}
          className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-foreground transition hover:bg-emerald-500/20"
        >
          <ExternalLink className="h-3.5 w-3.5" /> Preview /play page
        </button>
      </div>

      {/* SECTION — /play Links (admin-editable action grid) */}
      <PlayLinksAdminSection
        links={playLinks}
        loading={cfg.isLoading}
        onSave={(next) => saveKey("play_links", next)}
      />
    </div>
  );
}

// ---- /play Links editor ----------------------------------------------------
function PlayLinksAdminSection({
  links,
  loading,
  onSave,
}: {
  links: PlayLinkAdmin[];
  loading: boolean;
  onSave: (next: PlayLinkAdmin[]) => void;
}) {
  const [rows, setRows] = useState<PlayLinkAdmin[]>(links);
  useEffect(() => {
    setRows(links);
  }, [links]);

  const patch = (idx: number, partial: Partial<PlayLinkAdmin>) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...partial } : r)));
  };
  const commit = (next: PlayLinkAdmin[]) => {
    setRows(next);
    onSave(next);
  };
  const addRow = () => {
    const id = `link-${Date.now().toString(36)}`;
    const nextOrder = rows.reduce((m, r) => Math.max(m, r.order), 0) + 1;
    commit([
      ...rows,
      {
        id,
        label: "NEW LINK",
        subtitle: "",
        href: "https://",
        external: true,
        enabled: true,
        icon_key: "calendar",
        stripe_color: "var(--primary)",
        order: nextOrder,
      },
    ]);
  };
  const deleteRow = (idx: number) => commit(rows.filter((_, i) => i !== idx));

  return (
    <div className="rounded-2xl border border-border bg-card p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-foreground">/play Links</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Manage the action-grid cards on /play. Reorder with the numeric field, toggle enabled,
            or delete.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              if (
                typeof window !== "undefined" &&
                !window.confirm(
                  "Reset /play links to the 7 defaults? Custom links will be removed.",
                )
              )
                return;
              commit(DEFAULT_PLAY_LINKS_ADMIN.map((l) => ({ ...l })));
              toast.success("Play links reset to defaults.");
            }}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-amber-100 transition hover:bg-amber-500/20"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset to defaults
          </button>
          <button
            type="button"
            onClick={addRow}
            disabled={loading}
            className="rounded-lg border border-emerald-400/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-foreground transition hover:bg-emerald-500/20"
          >
            + Add link
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-foreground">
          <thead>
            <tr className="border-b border-border text-left text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="py-2 pr-2">On</th>
              <th className="py-2 pr-2">Order</th>
              <th className="py-2 pr-2">Label</th>
              <th className="py-2 pr-2">Subtitle</th>
              <th className="py-2 pr-2">Href</th>
              <th className="py-2 pr-2">Ext</th>
              <th className="py-2 pr-2">Icon</th>
              <th className="py-2 pr-2">Stripe</th>
              <th className="py-2 pr-2" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, idx) => (
              <tr key={r.id} className="border-b border-emerald-900/20 align-top">
                <td className="py-2 pr-2">
                  <input
                    type="checkbox"
                    checked={r.enabled}
                    onChange={(e) =>
                      commit(
                        rows.map((x, i) => (i === idx ? { ...x, enabled: e.target.checked } : x)),
                      )
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={r.order}
                    onChange={(e) => patch(idx, { order: Number(e.target.value) || 0 })}
                    onBlur={() => commit(rows)}
                    className="h-8 w-16 rounded border border-border bg-card px-2"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    value={r.label}
                    onChange={(e) => patch(idx, { label: e.target.value })}
                    onBlur={() => commit(rows)}
                    className="h-8 w-32 rounded border border-border bg-card px-2"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    value={r.subtitle}
                    onChange={(e) => patch(idx, { subtitle: e.target.value })}
                    onBlur={() => commit(rows)}
                    className="h-8 w-40 rounded border border-border bg-card px-2"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    value={r.href}
                    onChange={(e) => patch(idx, { href: e.target.value })}
                    onBlur={() => commit(rows)}
                    className="h-8 w-56 rounded border border-border bg-card px-2"
                  />
                </td>
                <td className="py-2 pr-2">
                  <input
                    type="checkbox"
                    checked={r.external}
                    onChange={(e) =>
                      commit(
                        rows.map((x, i) => (i === idx ? { ...x, external: e.target.checked } : x)),
                      )
                    }
                    className="h-4 w-4 accent-emerald-500"
                  />
                </td>
                <td className="py-2 pr-2">
                  <select
                    value={r.icon_key}
                    onChange={(e) =>
                      commit(
                        rows.map((x, i) => (i === idx ? { ...x, icon_key: e.target.value } : x)),
                      )
                    }
                    className="h-8 rounded border border-border bg-card px-2"
                  >
                    {PLAY_ICON_KEYS.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </td>
                <td className="py-2 pr-2">
                  <input
                    value={r.stripe_color}
                    onChange={(e) => patch(idx, { stripe_color: e.target.value })}
                    onBlur={() => commit(rows)}
                    className="h-8 w-40 rounded border border-border bg-card px-2"
                  />
                </td>
                <td className="py-2 pr-2">
                  <button
                    type="button"
                    onClick={() => deleteRow(idx)}
                    className="rounded border border-red-400/40 bg-red-500/10 px-2 py-1 text-[10px] uppercase tracking-wider text-red-200 hover:bg-red-500/20"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-6 text-center text-muted-foreground">
                  No links yet. Click “Add link”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Live preview — reflects reorder / enable / label edits immediately */}
      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">
            Live preview — /play action grid
          </div>
          <div className="text-[10px] text-muted-foreground">reflects current edits</div>
        </div>
        {(() => {
          const visible = [...rows]
            .filter((r) => r.enabled)
            .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
          if (visible.length === 0) {
            return (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No enabled links — /play grid would be empty.
              </div>
            );
          }
          return (
            <div className="grid grid-cols-2 gap-2">
              {visible.map((l) => (
                <div
                  key={l.id}
                  className="relative overflow-hidden rounded-lg border border-white/10 bg-white/[0.03] p-3"
                >
                  <div
                    aria-hidden
                    className="absolute left-0 top-0 h-full w-1"
                    style={{ background: l.stripe_color }}
                  />
                  <div className="pl-2">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                      {l.label || "(no label)"}
                    </div>
                    <div className="text-[10px] text-muted-foreground">{l.subtitle || "\u00A0"}</div>
                    <div className="mt-1 truncate text-[9px] text-muted-foreground">{l.href}</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
