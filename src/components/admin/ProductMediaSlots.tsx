import { useLayoutEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { createMediaActorScope, MediaActorScopeEnded } from "@/lib/store/media-actor-scope";
import { MediaLibrary } from "./MediaLibrary";
import { productMediaSlotNames } from "@/lib/store/product-media-slots";
import {
  readProductMediaSlotsFn,
  previewProductMediaSlotFn,
  confirmProductMediaSlotFn,
  getProductMediaSlotReceiptFn,
} from "@/lib/store/product-media-slots.functions";
import type { MediaAsset } from "@/lib/store/media-library";

const button = "min-h-11 rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-50";
type Props = { productId: string };
type Saved = Awaited<ReturnType<typeof readProductMediaSlotsFn>>;
type Proposal = Awaited<ReturnType<typeof previewProductMediaSlotFn>>;
type Picker = { ticket: number; generation: symbol };

export function ProductMediaSlots({ productId }: Props) {
  const { user, session, loading, authConfirmed, actorRevision } = useAuth();
  if (loading || !authConfirmed || !user || !session || session.user.id !== user.id) return null;
  return (
    <Scoped
      key={user.id + ":" + actorRevision + ":" + productId}
      productId={productId}
      actor={user.id}
      actorRevision={actorRevision}
    />
  );
}

function Scoped({
  productId,
  actor,
  actorRevision,
}: Props & { actor: string; actorRevision: number }) {
  const scopeRef = useRef<ReturnType<typeof createMediaActorScope> | null>(null);
  if (!scopeRef.current) scopeRef.current = createMediaActorScope(actor, actorRevision);
  const scope = scopeRef.current;
  const read = scope.wrap(useServerFn(readProductMediaSlotsFn)),
    preview = scope.wrap(useServerFn(previewProductMediaSlotFn)),
    confirm = scope.wrap(useServerFn(confirmProductMediaSlotFn)),
    receipt = scope.wrap(useServerFn(getProductMediaSlotReceiptFn));
  const [state, setState] = useState<Saved | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [slot, setSlot] = useState("social");
  const [gallery, setGallery] = useState("");
  const [asset, setAsset] = useState<MediaAsset | null>(null);
  const [picker, setPicker] = useState<Picker | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [uncertain, setUncertain] = useState<Proposal | null>(null);
  const lock = useRef<symbol | null>(null);
  const pickerRef = useRef<Picker | null>(null);
  const pending = useRef<Proposal | null>(null);

  useLayoutEffect(() => {
    scope.activate();
    const invalidate = () => {
      scope.dispose();
      lock.current = null;
      pickerRef.current = null;
      pending.current = null;
    };
    const unsubscribe = authBoot.subscribe(() => {
      if (!scope.isCurrent()) invalidate();
    });
    return () => {
      unsubscribe();
      invalidate();
    };
  }, [scope]);

  function closePicker() {
    pickerRef.current = null;
    setPicker(null);
  }
  function canEdit() {
    return scope.isCurrent() && !lock.current && !pending.current;
  }
  async function run(fn: (ticket: number) => Promise<void>, allowPending = false) {
    if (lock.current || !scope.isCurrent() || (!allowPending && pending.current)) return;
    const ticket = scope.capture();
    const operation = Symbol("product-media-slot-operation");
    lock.current = operation;
    closePicker();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await fn(ticket);
    } catch (cause) {
      if (
        lock.current === operation &&
        scope.isCurrent(ticket) &&
        !(cause instanceof MediaActorScopeEnded)
      ) {
        setError("Media slot unavailable or changed. Reload saved slots and preview again.");
      }
    } finally {
      if (lock.current === operation) {
        lock.current = null;
        if (scope.isCurrent(ticket)) setBusy(false);
      }
    }
  }

  const current = state?.slots.find((row) => row.slot_key === slot);
  async function propose(clear: boolean, ticket: number) {
    if (!state || pending.current) return;
    setProposal(null);
    const result = await preview({
      data: {
        productId,
        slot,
        expected: current?.version ?? 0,
        requestId: crypto.randomUUID(),
        assetId: clear ? null : (asset?.id ?? null),
        galleryImageId: clear ? null : gallery || null,
      },
    });
    scope.assertCurrent(ticket);
    // Keep the canonical signed request unchanged for confirmation and any retry.
    setProposal(Object.freeze({ ...result, request: Object.freeze({ ...result.request }) }));
  }
  async function apply(ticket: number) {
    const exact = pending.current ?? proposal;
    if (!exact) return;
    pending.current = exact;
    setUncertain(exact);
    const result = await confirm({ data: { request: exact.request, token: exact.token } });
    scope.assertCurrent(ticket);
    if (pending.current !== exact) return;
    pending.current = null;
    setUncertain(null);
    setState(result.state);
    setProposal(null);
    setMessage(
      (result.state
        ? "Saved and read back. Receipt: "
        : "Committed; refresh saved state. Receipt: ") + result.receipt.requestId,
    );
  }
  async function recover(ticket: number) {
    const exact = pending.current;
    if (!exact) return;
    const result = await receipt({ data: { productId, requestId: exact.request.requestId } });
    scope.assertCurrent(ticket);
    if (pending.current !== exact) return;
    if (!result) {
      setMessage("No receipt found yet. Recheck before starting a new request.");
      return;
    }
    pending.current = null;
    setUncertain(null);
    setProposal(null);
    setMessage("Committed receipt recovered. Refresh the saved slots.");
    const refreshed = await read({ data: { productId } }).catch(() => null);
    scope.assertCurrent(ticket);
    setState(refreshed);
  }

  return (
    <details className="space-y-3 rounded-xl border border-border p-3">
      <summary className="font-semibold text-sm cursor-pointer">Independent artwork slots</summary>
      <p className="text-xs text-muted-foreground">
        Use approved library artwork or an existing product gallery image. Grid thumbnail, gallery
        order and playback poster remain separate. Clearing a slot restores its fallback.
      </p>
      <button
        type="button"
        className={button}
        disabled={busy || !!uncertain}
        onClick={() =>
          void run(async (ticket) => {
            setProposal(null);
            const result = await read({ data: { productId } });
            scope.assertCurrent(ticket);
            setState(result);
          })
        }
      >
        Load saved slots
      </button>
      {uncertain && (
        <div className="space-y-2 rounded-lg border border-amber-500/50 p-3 text-xs" role="status">
          <p className="break-all">
            Outcome not yet reconciled. Request: {uncertain.request.requestId}
          </p>
          <button
            type="button"
            className={button}
            disabled={busy}
            onClick={() => void run(recover, true)}
          >
            Recover receipt
          </button>
        </div>
      )}
      {state && (
        <div className="space-y-3 text-sm">
          <label className="block">
            Artwork placement
            <select
              className="mt-1 w-full min-h-11 rounded-lg border bg-background p-2"
              value={slot}
              disabled={busy || !!uncertain}
              onChange={(event) => {
                if (!canEdit()) return;
                closePicker();
                setSlot(event.target.value);
                setProposal(null);
              }}
            >
              {productMediaSlotNames.map((name) => (
                <option key={name} value={name}>
                  {name.replaceAll("_", " ")}
                </option>
              ))}
              {state.variants.map((variant) => (
                <option key={variant.id} value={"variant:" + variant.id}>
                  Variant:{" "}
                  {[variant.size, variant.color, variant.sku].filter(Boolean).join(" / ") ||
                    variant.id}
                </option>
              ))}
            </select>
          </label>
          <p>
            Saved revision: {current?.version ?? 0}.{" "}
            {current?.asset_id || current?.gallery_image_id ? "Assigned" : "Using fallback"}.
          </p>
          <label className="block">
            Existing gallery image
            <select
              className="mt-1 w-full min-h-11 rounded-lg border bg-background p-2"
              value={gallery}
              disabled={busy || !!uncertain}
              onChange={(event) => {
                if (!canEdit()) return;
                closePicker();
                setGallery(event.target.value);
                setAsset(null);
                setProposal(null);
              }}
            >
              <option value="">Choose an image</option>
              {state.gallery.map((image, index) => (
                <option key={image.id} value={image.id}>
                  {image.alt || "Gallery image " + (index + 1)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={button}
            disabled={busy || !!uncertain}
            onClick={() => {
              if (!canEdit()) return;
              if (picker) closePicker();
              else {
                const opened = {
                  ticket: scope.capture(),
                  generation: Symbol("product-media-picker"),
                };
                pickerRef.current = opened;
                setPicker(opened);
              }
            }}
          >
            {picker ? "Close library" : "Choose verified library image"}
          </button>
          {picker && !uncertain && (
            <MediaLibrary
              imagesOnly
              onSelect={(selected) => {
                if (
                  pickerRef.current !== picker ||
                  !scope.isCurrent(picker.ticket) ||
                  lock.current ||
                  pending.current
                )
                  return;
                setAsset(selected);
                setGallery("");
                setProposal(null);
                closePicker();
              }}
            />
          )}
          {asset && (
            <div className="flex items-center gap-2">
              <img
                className="w-16 h-16 rounded object-contain"
                src={asset.publicUrl}
                alt={asset.alt || asset.name}
              />
              <span className="break-all">{asset.name}</span>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={busy || !!uncertain || (!asset && !gallery)}
              onClick={() => void run((ticket) => propose(false, ticket))}
            >
              Preview assignment
            </button>
            <button
              type="button"
              className={button}
              disabled={
                busy || !!uncertain || !current || (!current.asset_id && !current.gallery_image_id)
              }
              onClick={() => void run((ticket) => propose(true, ticket))}
            >
              Preview clear
            </button>
          </div>
          {proposal && (
            <div className="space-y-2 rounded-lg border p-3">
              <p>
                Confirm {proposal.request.slot}:{" "}
                {proposal.source ? "assign approved artwork" : "restore fallback"}
              </p>
              {proposal.source && (
                <img
                  src={proposal.source.url}
                  alt={proposal.source.alt ?? "Proposed artwork"}
                  className="max-h-48 max-w-full object-contain"
                />
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={button}
                  disabled={busy}
                  onClick={() => void run(apply, true)}
                >
                  {uncertain ? "Retry exact request" : "Apply slot change"}
                </button>
                <button
                  type="button"
                  className={button}
                  disabled={busy || !!uncertain}
                  onClick={() => {
                    if (canEdit()) setProposal(null);
                  }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {busy && <p role="status">Working…</p>}
      {message && (
        <p role="status" className="break-all text-xs">
          {message}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}
    </details>
  );
}
