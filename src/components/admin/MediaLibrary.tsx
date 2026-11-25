import { mediaSignedPut, mediaSignedPutUrl } from "@/lib/store/media-upload-client";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createMediaActorScope, MediaActorScopeEnded } from "@/lib/store/media-actor-scope";
import { isRasterMime } from "@/lib/store/media-raster";
import { GLB_STATIC_PROFILE } from "@/lib/store/media-glb";
import { StaticGlbViewer } from "@/components/media/StaticGlbViewer";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  createMediaUploadFn,
  finalizeMediaUploadFn,
  mediaUploadStatusFn,
  cancelMediaUploadFn,
  listMediaAssetsFn,
  editMediaAssetFn,
  getMediaUsageFn,
  listMediaJobsFn,
  createMediaDerivativeFn,
  importMediaArtworkFn,
  getMediaLineageFn,
  backfillMediaReferenceSourceFn,
  getMediaUploadCapabilitiesFn,
} from "@/lib/store/media-library.functions";
import {
  mediaMimes,
  supportedPublicUploadMimes,
  MEDIA_MAX,
  type MediaAsset,
  type MediaMime,
} from "@/lib/store/media-library";
const button = "min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
const field = "min-h-11 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm";
type LibraryProps = { onSelect?: (asset: MediaAsset) => void; imagesOnly?: boolean };
export function MediaLibrary(props: LibraryProps) {
  const { user, session, loading, authConfirmed, actorRevision } = useAuth();
  if (loading || !authConfirmed)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Checking your account…
      </p>
    );
  if (!user || !session || session.user.id !== user.id)
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Sign in to manage media.
      </p>
    );
  return (
    <ScopedMediaLibrary
      key={user.id + ":" + actorRevision}
      {...props}
      actor={user.id}
      actorRevision={actorRevision}
    />
  );
}
function ScopedMediaLibrary({
  onSelect,
  imagesOnly = false,
  actor,
  actorRevision,
}: LibraryProps & { actor: string; actorRevision: number }) {
  const scopeRef = useRef<ReturnType<typeof createMediaActorScope> | null>(null);
  if (!scopeRef.current) scopeRef.current = createMediaActorScope(actor, actorRevision);
  const scope = scopeRef.current;
  const list = scope.wrap(useServerFn(listMediaAssetsFn)),
    create = scope.wrap(useServerFn(createMediaUploadFn)),
    finalize = scope.wrap(useServerFn(finalizeMediaUploadFn)),
    status = scope.wrap(useServerFn(mediaUploadStatusFn)),
    cancel = scope.wrap(useServerFn(cancelMediaUploadFn)),
    edit = scope.wrap(useServerFn(editMediaAssetFn));
  const inspectUsage = scope.wrap(useServerFn(getMediaUsageFn)),
    listJobs = scope.wrap(useServerFn(listMediaJobsFn)),
    derive = scope.wrap(useServerFn(createMediaDerivativeFn)),
    importArtwork = scope.wrap(useServerFn(importMediaArtworkFn)),
    getLineage = scope.wrap(useServerFn(getMediaLineageFn)),
    backfill = scope.wrap(useServerFn(backfillMediaReferenceSourceFn)),
    readCapabilities = scope.wrap(useServerFn(getMediaUploadCapabilitiesFn));
  const [modelState, setModelState] = useState<
    "unchecked" | "checking" | "available" | "unavailable"
  >("unchecked");
  const [listState, setListState] = useState<"loading" | "ready" | "unavailable">("loading");
  const modelsAvailable = !imagesOnly && modelState === "available";
  const allowedMimes = supportedPublicUploadMimes(modelsAvailable).filter(
    (value) => !imagesOnly || value.startsWith("image/"),
  );
  const capabilityCancel = useRef<(() => void) | null>(null);
  const [sourceUrl, setSourceUrl] = useState("");
  const [jobs, setJobs] = useState<Awaited<ReturnType<typeof listMediaJobsFn>>["items"]>([]),
    [jobNext, setJobNext] = useState<number | null>(0),
    [showArchived, setShowArchived] = useState(false);
  const [width, setWidth] = useState(1200),
    [height, setHeight] = useState(630),
    [mode, setMode] = useState<"contain" | "crop">("contain");
  const [lineage, setLineage] = useState<Awaited<ReturnType<typeof getMediaLineageFn>> | null>(
    null,
  );
  const backfillRequest = useRef<{ source: string; requestId: string } | null>(null);
  const [usage, setUsage] = useState<Awaited<ReturnType<typeof getMediaUsageFn>> | null>(null);
  const [rows, setRows] = useState<MediaAsset[]>([]),
    [search, setSearch] = useState(""),
    [folder, setFolder] = useState(""),
    [mime, setMime] = useState<MediaMime | "">(""),
    [next, setNext] = useState<number | null>(0),
    [selected, setSelected] = useState<MediaAsset | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [licensed, setLicensed] = useState(false),
    [job, setJob] = useState<string | null>(null),
    [phase, setPhase] = useState(""),
    [uploadFolder, setUploadFolder] = useState("");
  const lock = useRef<symbol | null>(null),
    transfer = useRef<XMLHttpRequest | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  async function run(fn: () => Promise<void>) {
    if (lock.current || !scope.isCurrent()) return;
    const ticket = scope.capture(),
      operation = Symbol("media-operation");
    lock.current = operation;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      if (
        lock.current === operation &&
        scope.isCurrent(ticket) &&
        !(e instanceof MediaActorScopeEnded)
      )
        setError(e instanceof Error ? e.message : "Media operation failed.");
    } finally {
      if (lock.current === operation) {
        lock.current = null;
        if (scope.isCurrent(ticket)) {
          setBusy(false);
          setProgress(null);
        }
      }
    }
  }
  async function load(offset = 0, archived = showArchived) {
    if (!offset) setListState("loading");
    try {
      const result = await list({
        data: {
          search,
          offset,
          archived,
          ...(folder ? { folder } : {}),
          ...(mime ? { mime } : {}),
        },
      });
      setRows((prev) => (offset ? [...prev, ...result.items] : result.items));
      setNext(result.nextOffset);
      setListState("ready");
    } catch (failure) {
      if (!offset && scope.isCurrent()) {
        setRows([]);
        setNext(null);
        setListState("unavailable");
      }
      throw failure;
    }
  }
  async function checkModelSupport() {
    if (imagesOnly || capabilityCancel.current || !scope.isCurrent()) return;
    const ticket = scope.capture();
    const controller = new AbortController();
    let rejectStopped!: (reason: Error) => void;
    const stopped = new Promise<never>((_, reject) => {
      rejectStopped = reject;
    });
    const stop = () => {
      controller.abort();
      rejectStopped(new Error("Model support check ended."));
    };
    capabilityCancel.current = stop;
    const timeout = setTimeout(stop, 4000);
    setModelState("checking");
    try {
      const result = await scope.call(() =>
        Promise.race([readCapabilities({ signal: controller.signal }), stopped]),
      );
      setModelState(
        result.modelsAvailable === true && result.modelProfile === GLB_STATIC_PROFILE
          ? "available"
          : "unavailable",
      );
    } catch (failure) {
      if (scope.isCurrent(ticket) && !(failure instanceof MediaActorScopeEnded))
        setModelState("unavailable");
    } finally {
      clearTimeout(timeout);
      if (capabilityCancel.current === stop) capabilityCancel.current = null;
    }
  }
  async function loadJobs(offset = 0) {
    const result = await listJobs({ data: { offset } });
    setJobs((prev) => (offset ? [...prev, ...result.items] : result.items));
    setJobNext(result.nextOffset);
  }
  const initialLoad = useRef(() =>
    run(async () => {
      await load();
      await loadJobs();
    }),
  );
  const initialCapabilities = useRef(checkModelSupport);
  useLayoutEffect(() => {
    scope.activate();
    const abortOwnTransfer = () => {
      const current = transfer.current;
      transfer.current = null;
      current?.abort();
      capabilityCancel.current?.();
      capabilityCancel.current = null;
    };
    const unsubscribe = authBoot.subscribe(() => {
      if (scope.isCurrent()) return;
      scope.dispose();
      lock.current = null;
      backfillRequest.current = null;
      abortOwnTransfer();
    });
    return () => {
      unsubscribe();
      scope.dispose();
      lock.current = null;
      backfillRequest.current = null;
      abortOwnTransfer();
    };
  }, [scope]);
  useEffect(() => {
    void initialLoad.current();
    void initialCapabilities.current();
  }, [scope]);
  async function finish(id: string) {
    setPhase("Verifying bytes and checksum");
    const result = await finalize({ data: { id } });
    if (!imagesOnly || result.asset.mime.startsWith("image/")) setSelected(result.asset);
    setPhase("Ready");
    setJob(null);
    await load();
    await loadJobs();
  }
  async function upload(file: File) {
    const ticket = scope.capture();
    if (!licensed) throw new Error("Confirm public rights first.");
    const reportedType = file.type.toLowerCase();
    const modelFile =
      reportedType === "model/gltf-binary" ||
      ((!reportedType || reportedType === "application/octet-stream") && /\.glb$/i.test(file.name));
    const uploadMime = modelFile ? "model/gltf-binary" : reportedType;
    if (
      !allowedMimes.some((value) => value === uploadMime) ||
      file.size < 12 ||
      file.size > MEDIA_MAX
    )
      throw new Error("Unsupported format or file exceeds 20 MB.");
    let uploadFile = file;
    if (modelFile) {
      setPhase("Checking static model geometry");
      const { inspectStaticGlb } = await scope.call(() => import("@/lib/store/media-glb"));
      const bytes = await scope.call(() => file.arrayBuffer());
      inspectStaticGlb(new Uint8Array(bytes));
      scope.assertCurrent(ticket);
      uploadFile = new File([file], file.name, {
        type: "model/gltf-binary",
        lastModified: file.lastModified,
      });
    }
    setPhase("Preparing private staging");
    const result = await create({
      data: {
        requestId: crypto.randomUUID(),
        name: file.name,
        folder: uploadFolder,
        mime: uploadMime as MediaMime,
        bytes: file.size,
        publicLicensed: true,
      },
    });
    setJob(result.id);
    setPhase("Uploading to private staging");
    const base = import.meta.env.VITE_SUPABASE_URL,
      apiKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    const accessToken = scope.accessToken(ticket);
    if (!base || !apiKey) throw new Error("Sign in again to resume the upload.");
    const url = mediaSignedPutUrl(base, result.path, result.token, actor);
    setProgress(0);
    await scope.call(() =>
      mediaSignedPut({
        url,
        file: uploadFile,
        apiKey,
        accessToken,
        onProgress: (p) => {
          if (scope.isCurrent(ticket)) setProgress(p);
        },
        transfer,
      }),
    );
    setProgress(null);
    await finish(result.id);
  }
  useEffect(() => {
    if (scope.isCurrent()) {
      setUsage(null);
      setLineage(null);
    }
  }, [scope, selected?.id]);
  const visible = imagesOnly ? rows.filter((a) => a.mime.startsWith("image/")) : rows;
  return (
    <section className="min-w-0 space-y-4 rounded-xl border border-border p-3">
      <h2 className="text-lg font-semibold">Media library</h2>
      <p className="text-xs text-muted-foreground">
        Public, licensed storefront assets only. Paid downloads remain in private product storage.
        Public PDFs are held until document scanning is available. Video: finalized H.264 MP4 or
        VP8/VP9/AV1 WebM; mono/stereo compatible audio; container and encoded packets verified
        before publication.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-sm">
          Search
          <input className={field} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
        <label className="text-sm">
          Folder filter
          <input
            className={field}
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="campaigns/winter"
          />
        </label>
        <label className="text-sm">
          Format
          <select
            className={field}
            value={mime}
            onChange={(e) => setMime(e.target.value as MediaMime | "")}
          >
            <option value="">All</option>
            {mediaMimes
              .filter((m) => !imagesOnly || m.startsWith("image/"))
              .map((m) => (
                <option key={m}>{m}</option>
              ))}
          </select>
        </label>
      </div>
      <button
        className={button}
        type="button"
        disabled={busy}
        onClick={() => void run(() => load())}
      >
        Apply filters
      </button>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          disabled={busy}
          checked={showArchived}
          onChange={(e) => {
            const v = e.target.checked;
            setShowArchived(v);
            setSelected(null);
            void run(() => load(0, v));
          }}
        />{" "}
        Show archived assets
      </label>
      <div className="space-y-2 rounded-lg border p-3">
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={licensed}
            onChange={(e) => setLicensed(e.target.checked)}
          />{" "}
          I own or have permission to publish this file, and it contains no private or paid
          originals.
        </label>
        <label className="text-sm">
          Upload folder
          <input
            className={field}
            value={uploadFolder}
            onChange={(e) => setUploadFolder(e.target.value)}
          />
        </label>
        <label className="block text-sm">
          Choose file (images up to 8 MB / 4 MP; GIF up to 4 MB; video up to 20 MB, 180 seconds,
          1080p-equivalent)
          <input
            type="file"
            className="block w-full"
            accept={[...allowedMimes, ...(modelsAvailable ? [".glb"] : [])].join(",")}
            disabled={busy || !licensed}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void run(() => upload(file));
            }}
          />
        </label>
        {!imagesOnly && (
          <div className="space-y-2 rounded-lg border border-border p-3">
            <p role="status" className="text-sm">
              {modelState === "available"
                ? "Static GLB uploads are available."
                : modelState === "checking"
                  ? "Checking 3D upload support…"
                  : modelState === "unavailable"
                    ? "3D uploads are unavailable."
                    : "3D upload support has not been checked."}
            </p>
            <p className="text-xs text-muted-foreground">
              Static GLB models up to 20 MB, with embedded PNG or JPEG textures. Animation, external
              resources and compressed geometry are unsupported. Files are verified before
              publication.
            </p>
            <button
              type="button"
              className={button}
              disabled={busy || modelState === "checking"}
              onClick={() => void checkModelSupport()}
            >
              Check 3D upload support
            </button>
          </div>
        )}
        <label className="block text-sm">
          Import existing ILWIR artwork URL
          <input
            className={field}
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://ilwirsports.app/store/..."
          />
        </label>
        <p className="text-xs text-muted-foreground">
          Direct public JPEG, PNG or WebP only, from ILWIR store or configured public artwork
          storage. No signed or arbitrary external URLs.
        </p>
        <button
          className={button}
          type="button"
          disabled={busy || !licensed || !sourceUrl.trim()}
          onClick={() =>
            void run(async () => {
              setPhase("Importing and verifying artwork");
              const result = await importArtwork({
                data: { url: sourceUrl, folder: uploadFolder || "imports", publicLicensed: true },
              });
              setSelected(result.asset);
              setPhase("Verified import");
              setSourceUrl("");
              await load();
              await loadJobs();
            })
          }
        >
          Import artwork
        </button>
        {phase && (
          <div role="status" className="text-sm">
            {phase}
            {busy && (
              <progress
                aria-label="Media operation in progress"
                className="block w-full"
                value={progress ?? undefined}
                max={100}
              />
            )}
          </div>
        )}

        {busy && progress !== null && (
          <button className={button} type="button" onClick={() => transfer.current?.abort()}>
            Stop transfer
          </button>
        )}
        {job && (
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const result = await status({ data: { id: job } });
                  setPhase(result.state + (result.failure ? ": " + result.failure : ""));
                  if (result.asset) {
                    if (!imagesOnly || result.asset.mime.startsWith("image/"))
                      setSelected(result.asset);
                    setJob(null);
                    await load();
                  }
                })
              }
            >
              Check status
            </button>
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() => void run(() => finish(job))}
            >
              Retry verification
            </button>
            <button
              className={button}
              type="button"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await cancel({ data: { id: job } });
                  setJob(null);
                  setPhase("Cancelled");
                  await loadJobs();
                })
              }
            >
              Cancel upload
            </button>
          </div>
        )}
      </div>
      <details className="rounded-lg border p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          My upload, import and derivative jobs
        </summary>
        <button
          type="button"
          className={button}
          disabled={busy}
          onClick={() => void run(() => loadJobs())}
        >
          Refresh jobs
        </button>
        <ul className="space-y-2">
          {jobs.map((j) => (
            <li key={j.id} className="min-w-0 rounded border p-2 text-xs">
              <p className="break-all font-medium">{j.name}</p>
              <p>
                {j.origin_kind} · {j.state} · {j.attempts}/3 attempts
              </p>
              {j.failure && <p role="status">{j.failure}</p>}
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const r = await status({ data: { id: j.id } });
                    setPhase(r.state);
                    setJob(r.state === "ready" || r.state === "cancelled" ? null : j.id);
                    if (r.asset && (!imagesOnly || r.asset.mime.startsWith("image/")))
                      setSelected(r.asset);
                  })
                }
              >
                Inspect job
              </button>
            </li>
          ))}
        </ul>
        {jobNext !== null && (
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void run(() => loadJobs(jobNext))}
          >
            More jobs
          </button>
        )}
      </details>
      {error && (
        <p role="alert" className="break-words text-sm text-rose-300">
          {error}
        </p>
      )}
      {listState === "loading" && (
        <p role="status" className="text-sm text-muted-foreground">
          Loading media…
        </p>
      )}
      {listState === "unavailable" && (
        <p role="status" className="text-sm text-muted-foreground">
          The media list could not be loaded. Apply the filters to retry.
        </p>
      )}
      {listState === "ready" && !visible.length && (
        <p className="text-sm text-muted-foreground">No matching media.</p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((a) => (
          <button
            type="button"
            className="min-w-0 rounded-lg border p-2 text-left"
            key={a.id}
            disabled={busy}
            onClick={() => {
              if (scope.isCurrent()) setSelected(a);
            }}
          >
            {a.mime.startsWith("image/") ? (
              <img
                src={a.publicUrl}
                alt={a.alt || a.name}
                loading="lazy"
                className="h-24 w-full rounded object-contain"
              />
            ) : (
              <span className="flex h-24 items-center justify-center text-xs">{a.mime}</span>
            )}
            <span className="block break-all text-xs">{a.name}</span>
          </button>
        ))}
      </div>
      {listState === "ready" && next !== null && (
        <button
          className={button}
          type="button"
          disabled={busy}
          onClick={() => void run(() => load(next))}
        >
          Load more
        </button>
      )}
      {selected && (
        <fieldset className="space-y-2 rounded-xl border p-3">
          <legend>File details</legend>
          {selected.mime.startsWith("image/") ? (
            <img
              className="max-h-56 max-w-full rounded"
              src={selected.publicUrl}
              alt={selected.alt || selected.name}
            />
          ) : selected.mime.startsWith("video/") ? (
            <video
              controls
              playsInline
              preload="metadata"
              src={selected.publicUrl}
              className="max-h-56 w-full"
              aria-label={selected.name}
            />
          ) : selected.mime === "model/gltf-binary" ? (
            <StaticGlbViewer
              asset={{
                publicUrl: selected.publicUrl,
                sha256: selected.sha256,
                bytes: selected.bytes,
                inspection: selected.inspection ?? null,
                name: selected.name,
                alt: selected.alt,
              }}
              scopeKey={actor + ":" + actorRevision + ":" + selected.id}
            />
          ) : (
            <a href={selected.publicUrl} target="_blank" rel="noopener noreferrer">
              Open public document
            </a>
          )}
          <p className="break-all text-xs">
            {selected.mime} · {selected.bytes.toLocaleString()} bytes · SHA-256 {selected.sha256}
          </p>
          <label className="block text-sm">
            Name
            <input
              className={field}
              value={selected.name}
              onChange={(e) => setSelected({ ...selected, name: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            Folder
            <input
              className={field}
              value={selected.folder}
              onChange={(e) => setSelected({ ...selected, folder: e.target.value })}
            />
          </label>
          <label className="block text-sm">
            Alternative text
            <input
              className={field}
              value={selected.alt}
              onChange={(e) => setSelected({ ...selected, alt: e.target.value })}
            />
          </label>
          {selected.mime !== "model/gltf-binary" && (
            <div className="grid grid-cols-2 gap-2">
              {(["focal_x", "focal_y"] as const).map((key) => (
                <label key={key} className="text-sm">
                  {key === "focal_x" ? "Horizontal focal point" : "Vertical focal point"}
                  <input
                    className="w-full"
                    type="range"
                    min="0"
                    max="1"
                    step=".01"
                    value={selected[key]}
                    onChange={(e) => setSelected({ ...selected, [key]: Number(e.target.value) })}
                  />
                </label>
              ))}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const a = await edit({
                    data: {
                      id: selected.id,
                      expected: selected.version,
                      name: selected.name,
                      folder: selected.folder,
                      alt: selected.alt,
                      focalX: selected.focal_x,
                      focalY: selected.focal_y,
                      archived: selected.archived,
                    },
                  });
                  setSelected(a);
                  await load();
                })
              }
            >
              Save details
            </button>
            {onSelect &&
              !selected.archived &&
              (!imagesOnly || selected.mime.startsWith("image/")) && (
                <button
                  className={button}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (scope.isCurrent()) onSelect(selected);
                  }}
                >
                  Use selected file
                </button>
              )}
            <button
              type="button"
              className={button}
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await edit({
                    data: {
                      id: selected.id,
                      expected: selected.version,
                      name: selected.name,
                      folder: selected.folder,
                      alt: selected.alt,
                      focalX: selected.focal_x,
                      focalY: selected.focal_y,
                      archived: !selected.archived,
                    },
                  });
                  setSelected(null);
                  await load();
                })
              }
            >
              {selected.archived ? "Restore to library" : "Archive from library"}
            </button>
          </div>
          {!selected.archived && isRasterMime(selected.mime) && (
            <div className="space-y-2 rounded-lg border p-3">
              <h3 className="font-semibold text-sm">Create optimized copy</h3>
              <p className="text-xs text-muted-foreground">
                Creates a new WebP from this approved asset, using the focal point. Never changes
                the original or its references; never upscales.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-sm">
                  Max width
                  <input
                    type="number"
                    min={32}
                    max={2048}
                    className={field}
                    value={width}
                    onChange={(e) => setWidth(Number(e.target.value))}
                  />
                </label>
                <label className="text-sm">
                  Max height
                  <input
                    type="number"
                    min={32}
                    max={2048}
                    className={field}
                    value={height}
                    onChange={(e) => setHeight(Number(e.target.value))}
                  />
                </label>
              </div>
              <label className="block text-sm">
                Fit
                <select
                  className={field}
                  value={mode}
                  onChange={(e) => setMode(e.target.value as "contain" | "crop")}
                >
                  <option value="contain">Preserve full image</option>
                  <option value="crop">Crop to target aspect ratio</option>
                </select>
              </label>
              <button
                type="button"
                className={button}
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const result = await derive({
                      data: {
                        id: selected.id,
                        width,
                        height,
                        mode,
                        focalX: selected.focal_x,
                        focalY: selected.focal_y,
                      },
                    });
                    setSelected(result.asset);
                    setPhase("Verified copy: " + result.width + " × " + result.height);
                    await load();
                    await loadJobs();
                  })
                }
              >
                Save optimized copy
              </button>
            </div>
          )}
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() =>
              void run(async () => setLineage(await getLineage({ data: { id: selected.id } })))
            }
          >
            Inspect source and processing receipts
          </button>
          {lineage && lineage.assetId === selected.id && (
            <div className="space-y-2 rounded-lg border p-2 text-xs">
              <p>
                Immutable source receipts ({lineage.receipts.length}
                {lineage.truncated ? "+" : ""})
              </p>
              {!lineage.receipts.length && <p>No recorded source receipt.</p>}
              <ul className="max-h-56 space-y-2 overflow-auto">
                {lineage.receipts.map((r) => (
                  <li key={r.jobId} className="break-all border-b pb-2">
                    <p>
                      {r.origin_kind === "legacy" ? "Legacy source not established" : r.origin_kind}{" "}
                      · {new Date(r.createdAt).toLocaleString()}
                    </p>
                    {r.origin_url && <p>Imported from: {r.origin_url}</p>}
                    {r.origin_source_id && <p>Source asset ID: {r.origin_source_id}</p>}
                    {r.output_width && (
                      <p>
                        Verified output: {r.output_width} × {r.output_height}
                      </p>
                    )}
                    <p>Receipt: {r.jobId}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() =>
              void run(async () => setUsage(await inspectUsage({ data: { id: selected.id } })))
            }
          >
            Inspect asset usages
          </button>
          {usage && usage.assetId === selected.id && (
            <div role="status" className="min-w-0 space-y-1 rounded-lg border p-2 text-xs">
              <p>
                {usage.matchedCount} known references. {usage.note}
              </p>
              {usage.incompleteSources.length > 0 && (
                <p>Incomplete sources: {usage.incompleteSources.join(", ")}</p>
              )}
              {usage.indexAvailable && (
                <details className="rounded border p-2">
                  <summary>Known-source index coverage</summary>
                  <ul className="space-y-2">
                    {usage.coverage.map((c) => (
                      <li key={c.source} className="break-words border-b pb-1">
                        <p>
                          {c.source}: {c.backfilled ? "Backfilled" : "Pending"}; {c.scanned}{" "}
                          scanned; {c.gapCount} oversized gaps
                        </p>
                        {usage.canBackfill && !c.backfilled && (
                          <button
                            type="button"
                            className={button}
                            disabled={busy}
                            onClick={() =>
                              void run(async () => {
                                const request =
                                  backfillRequest.current?.source === c.source
                                    ? backfillRequest.current
                                    : { source: c.source, requestId: crypto.randomUUID() };
                                backfillRequest.current = request;
                                await backfill({
                                  data: {
                                    source: c.source,
                                    requestId: request.requestId,
                                    limit: 25,
                                  },
                                });
                                backfillRequest.current = null;
                                setUsage(await inspectUsage({ data: { id: selected.id } }));
                              })
                            }
                          >
                            Index next 25 records
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              <ul className="max-h-48 overflow-auto">
                {usage.usage.map((u, i) => (
                  <li className="break-all" key={i}>
                    {u.surface} · {u.recordId} · {u.field}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Archiving hides this file from selection without deleting it or changing existing
            references. Physical deletion remains blocked even when all known sources are indexed;
            external references and future writers may be unknown.
          </p>
        </fieldset>
      )}
    </section>
  );
}
