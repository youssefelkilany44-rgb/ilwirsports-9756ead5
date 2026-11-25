import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { glbViewerReceipt, type GlbViewerAsset } from "@/lib/store/media-glb-fetch";
import type { GlbViewerHandle } from "@/lib/store/media-glb-viewer.client";

export type StaticGlbViewerProps = {
  asset: GlbViewerAsset;
  /** Include the current actor/session epoch when used in a private management surface. */
  scopeKey: string;
};
const button =
  "min-h-11 min-w-0 rounded-lg border border-border px-2 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50";

const useViewerLifetimeEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function StaticGlbViewer({ asset, scopeKey }: StaticGlbViewerProps) {
  const identity = JSON.stringify([scopeKey, asset.publicUrl, asset.sha256, asset.bytes]);
  return <ScopedGlbViewer key={identity} asset={asset} />;
}

function ScopedGlbViewer({ asset }: Pick<StaticGlbViewerProps, "asset">) {
  const [phase, setPhase] = useState<"idle" | "loading" | "ready" | "error" | "unverified">("idle");
  const labelId = useId();
  const descriptionId = useId();
  const host = useRef<HTMLDivElement>(null);
  const openButton = useRef<HTMLButtonElement>(null);
  const firstControl = useRef<HTMLButtonElement>(null);
  const handle = useRef<GlbViewerHandle | null>(null);
  const controller = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const pendingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);
  const focusOnClose = useRef(false);
  const label = asset.alt?.trim() || asset.name;

  const release = useCallback(() => {
    sequence.current++;
    if (pendingTimeout.current !== null) clearTimeout(pendingTimeout.current);
    pendingTimeout.current = null;
    controller.current?.abort();
    controller.current = null;
    handle.current?.dispose();
    handle.current = null;
  }, []);
  useViewerLifetimeEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      release();
    };
  }, [release]);
  useEffect(() => {
    if (phase === "idle" && focusOnClose.current) {
      focusOnClose.current = false;
      openButton.current?.focus();
    }
  }, [phase]);
  useEffect(() => {
    if (phase === "ready") firstControl.current?.focus();
  }, [phase]);
  function close() {
    release();
    focusOnClose.current = true;
    setPhase("idle");
  }
  async function open() {
    if (phase === "loading" || phase === "ready") return;
    release();
    try {
      glbViewerReceipt(asset);
    } catch {
      setPhase("unverified");
      return;
    }
    const request = sequence.current;
    const transfer = new AbortController();
    controller.current = transfer;
    const current = () =>
      mounted.current && sequence.current === request && !transfer.signal.aborted;
    setPhase("loading");
    const failed = () => {
      if (!current()) return;
      release();
      setPhase("error");
    };
    const timeout = setTimeout(failed, 20_000);
    pendingTimeout.current = timeout;
    try {
      const runtime = await import("@/lib/store/media-glb-viewer.client");
      if (!current() || !host.current) return;
      const result = await runtime.mountStaticGlb(host.current, asset, {
        base: import.meta.env.VITE_SUPABASE_URL,
        signal: transfer.signal,
        labelledBy: labelId,
        onFailure: failed,
      });
      if (!current()) {
        result.dispose();
        return;
      }
      handle.current = result;
      setPhase("ready");
    } catch {
      failed();
    } finally {
      clearTimeout(timeout);
      if (pendingTimeout.current === timeout) pendingTimeout.current = null;
    }
  }
  return (
    <figure className="min-w-0 space-y-3" aria-labelledby={labelId}>
      <figcaption id={labelId} className="text-sm font-medium">
        3D preview: {label}
      </figcaption>
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted/40">
        <div ref={host} className="absolute inset-0" />
        {phase !== "ready" && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center text-sm text-muted-foreground">
            <svg
              aria-hidden="true"
              width="44"
              height="44"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M12 2 3 7v10l9 5 9-5V7L12 2Z M3 7l9 5 9-5 M12 12v10" />
            </svg>
            {phase === "loading" ? <p role="status">Loading 3D preview…</p> : <p>3D model</p>}
          </div>
        )}
      </div>
      {phase === "unverified" && (
        <p role="alert" className="text-sm">
          This model’s verified file details are missing or invalid. Reload the media library before
          retrying.
        </p>
      )}
      {phase === "error" && (
        <p role="alert" className="text-sm">
          The 3D preview is unavailable. You can try again.
        </p>
      )}
      {(phase === "idle" || phase === "error" || phase === "unverified") && (
        <button ref={openButton} type="button" className={button} onClick={() => void open()}>
          {phase === "idle" ? "Open 3D preview" : "Retry 3D preview"}
        </button>
      )}
      {phase === "loading" && (
        <button type="button" className={button} onClick={close}>
          Cancel preview
        </button>
      )}
      {phase === "ready" && (
        <>
          <p id={descriptionId} className="text-xs text-muted-foreground">
            Drag to rotate. Pinch or use the controls to zoom.
          </p>
          <div
            className="grid grid-cols-4 gap-2"
            role="group"
            aria-label="3D preview controls"
            aria-describedby={descriptionId}
          >
            <button
              ref={firstControl}
              type="button"
              className={button}
              aria-label="Rotate model left"
              onClick={() => handle.current?.rotate(-Math.PI / 8, 0)}
            >
              Left
            </button>
            <button
              type="button"
              className={button}
              aria-label="Rotate model right"
              onClick={() => handle.current?.rotate(Math.PI / 8, 0)}
            >
              Right
            </button>
            <button
              type="button"
              className={button}
              aria-label="Rotate model up"
              onClick={() => handle.current?.rotate(0, -Math.PI / 12)}
            >
              Up
            </button>
            <button
              type="button"
              className={button}
              aria-label="Rotate model down"
              onClick={() => handle.current?.rotate(0, Math.PI / 12)}
            >
              Down
            </button>
            <button
              type="button"
              className={button}
              aria-label="Zoom in on model"
              onClick={() => handle.current?.zoom(0.8)}
            >
              Closer
            </button>
            <button
              type="button"
              className={button}
              aria-label="Zoom out from model"
              onClick={() => handle.current?.zoom(1.25)}
            >
              Farther
            </button>
            <button type="button" className={button} onClick={() => handle.current?.reset()}>
              Reset
            </button>
            <button type="button" className={button} onClick={close}>
              Close
            </button>
          </div>
        </>
      )}
    </figure>
  );
}
