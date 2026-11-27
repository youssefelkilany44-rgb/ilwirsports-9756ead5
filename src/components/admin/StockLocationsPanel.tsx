import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/lib/auth";
import { authBoot } from "@/lib/auth-boot";
import { useIsAuthLapsed } from "@/lib/auth-lapse";
import { listStockLocations, manageStockLocations } from "@/lib/store/stock-location.functions";
import {
  stockLocationManageInputSchema,
  type StockLocation,
  type StockLocationManageInput,
  type StockLocationManageResult,
} from "@/lib/store/stock-location-contract";

type Preview = Extract<StockLocationManageResult, { mode: "preview" }>;
type Confirmed = Extract<StockLocationManageResult, { mode: "confirmed" }>;
type Operation = "create" | "edit" | "deactivate" | "reactivate";
const button =
  "min-h-11 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const inputClass =
  "mt-1 min-h-11 w-full rounded-xl border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2";
const actionName: Record<Operation, string> = {
  create: "Add location",
  edit: "Rename location",
  deactivate: "Deactivate location",
  reactivate: "Reactivate location",
};

/** Authenticated metadata editor; inventory quantities remain under the existing stock authority. */
export function StockLocationsPanel({ active = true }: { active?: boolean }) {
  const { user, authConfirmed, actorRevision } = useAuth();
  const lapsed = useIsAuthLapsed();
  const current = authBoot.getState();
  if (
    !user ||
    !authConfirmed ||
    lapsed ||
    !current.authConfirmed ||
    current.user?.id !== user.id ||
    current.actorRevision !== actorRevision
  )
    return null;
  return (
    <StockLocationsEditor
      key={`${user.id}:${actorRevision}`}
      actorId={user.id}
      actorRevision={actorRevision}
      active={active}
    />
  );
}

function StockLocationsEditor({
  actorId,
  actorRevision,
  active,
}: {
  actorId: string;
  actorRevision: number;
  active: boolean;
}) {
  const list = useServerFn(listStockLocations);
  const manage = useServerFn(manageStockLocations);
  const mounted = useRef(true);
  const operationSequence = useRef(0);
  const busyRef = useRef(false);
  const unknownAttemptRef = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      operationSequence.current += 1;
    };
  }, []);
  const isCurrentActor = () => {
    const current = authBoot.getState();
    return (
      mounted.current &&
      current.authConfirmed &&
      current.user?.id === actorId &&
      current.actorRevision === actorRevision
    );
  };
  const [includeInactive, setIncludeInactive] = useState(false);
  const [cursor, setCursor] = useState<string | undefined>();
  const [previousCursors, setPreviousCursors] = useState<(string | undefined)[]>([]);
  const [operation, setOperation] = useState<Operation>("create");
  const [selected, setSelected] = useState<StockLocation | null>(null);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmed, setConfirmed] = useState<Confirmed | null>(null);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["stock-locations", actorId, actorRevision, includeInactive, cursor ?? null],
    queryFn: async () => {
      if (!isCurrentActor()) throw new Error("Account changed");
      try {
        const result = await list({
          data: { include_inactive: includeInactive, cursor, limit: 20 },
        });
        if (!isCurrentActor()) throw new Error("Account changed");
        return result;
      } catch (error) {
        if (!isCurrentActor()) throw new Error("Account changed");
        throw error;
      }
    },
    enabled: active && isCurrentActor(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
    placeholderData: () => undefined,
    throwOnError: false,
    meta: { errorHandledLocally: true },
  });
  const locked = pending || uncertain;
  const visibleList = !query.isFetching && !query.isError ? query.data : undefined;

  function begin(next: Operation, location: StockLocation | null = null) {
    if (!isCurrentActor() || busyRef.current || unknownAttemptRef.current) return;
    operationSequence.current += 1;
    setOperation(next);
    setSelected(location);
    setCode(location?.code ?? "");
    setName(location?.name ?? "");
    setPreview(null);
    setConfirmed(null);
    setMessage(null);
  }
  function revise(field: "code" | "name", value: string) {
    if (!isCurrentActor() || busyRef.current || unknownAttemptRef.current) return;
    operationSequence.current += 1;
    if (field === "code") setCode(value);
    else setName(value);
    setPreview(null);
    setConfirmed(null);
    setMessage(null);
  }
  async function review() {
    if (!isCurrentActor() || busyRef.current || unknownAttemptRef.current) return;
    const request =
      operation === "create"
        ? { operation, code, name }
        : operation === "edit"
          ? { operation, location_id: selected?.id, name }
          : { operation, location_id: selected?.id };
    const parsed = stockLocationManageInputSchema.safeParse({ mode: "preview", request });
    if (!parsed.success) {
      setMessage(
        "Check the location code and name. Use a lowercase code and a name without surrounding spaces.",
      );
      return;
    }
    const sequence = ++operationSequence.current;
    busyRef.current = true;
    setPending(true);
    setMessage(null);
    setConfirmed(null);
    try {
      const result = await manage({ data: parsed.data });
      if (!isCurrentActor() || operationSequence.current !== sequence) return;
      if (result.mode !== "preview") throw new Error("Preview unavailable");
      setPreview(result);
    } catch {
      if (!isCurrentActor() || operationSequence.current !== sequence) return;
      setPreview(null);
      setMessage(
        "Could not prepare this change. Refresh the locations and review the details again.",
      );
    } finally {
      if (isCurrentActor() && operationSequence.current === sequence) {
        busyRef.current = false;
        setPending(false);
      }
    }
  }
  async function confirm() {
    if (!isCurrentActor() || busyRef.current || !preview) return;
    const sequence = ++operationSequence.current;
    const approved: StockLocationManageInput = {
      mode: "confirm",
      request: preview.request,
      confirmation_token: preview.confirmation_token,
    };
    busyRef.current = true;
    setPending(true);
    setMessage(null);
    let receiptVerified = false;
    try {
      const result = await manage({ data: approved });
      if (!isCurrentActor() || operationSequence.current !== sequence) return;
      if (result.mode === "refused") {
        if (result.attempt_outcome !== "not_applied") throw new Error("Result unavailable");
        if (unknownAttemptRef.current) {
          setMessage(
            "This attempt was refused, but an earlier attempt still has an unknown result. Keep this confirmation for review; an administrator must resolve the earlier operation before a new change is requested.",
          );
        } else {
          setPreview(null);
          setMessage(
            "This attempt was refused without applying a change. Refresh the location details and request a new review.",
          );
          void query.refetch({ throwOnError: false });
        }
        return;
      }
      if (result.mode !== "confirmed") throw new Error("Result unavailable");
      receiptVerified = true;
      unknownAttemptRef.current = false;
      setConfirmed(result);
      setPreview(null);
      setUncertain(false);
      // This read is separate from the immutable operation receipt above.
      await query.refetch({ throwOnError: true });
    } catch {
      if (!isCurrentActor() || operationSequence.current !== sequence) return;
      // The immutable operation result and the current-list read have independent outcomes.
      unknownAttemptRef.current = !receiptVerified;
      setUncertain(!receiptVerified);
      setMessage(
        receiptVerified
          ? "Your change is recorded, but the current locations could not be refreshed. Refresh the list when the service is available."
          : "The change could not be verified. Retry this exact confirmation. After expiry only a committed receipt can be recovered. If no receipt is visible, retain the original approval and have an administrator reconcile it.",
      );
    } finally {
      if (isCurrentActor() && operationSequence.current === sequence) {
        busyRef.current = false;
        setPending(false);
      }
    }
  }

  if (!isCurrentActor()) return null;
  return (
    <section className="space-y-5" aria-label="Stock location directory">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="inline-flex min-h-11 items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={includeInactive}
            disabled={locked}
            onChange={(event) => {
              if (!isCurrentActor() || busyRef.current || unknownAttemptRef.current) return;
              setIncludeInactive(event.target.checked);
              setCursor(undefined);
              setPreviousCursors([]);
            }}
          />
          Include inactive locations
        </label>
        <button
          type="button"
          className={button}
          disabled={query.isFetching || pending}
          onClick={() => {
            if (isCurrentActor() && !busyRef.current) void query.refetch();
          }}
        >
          Refresh locations
        </button>
      </div>
      {query.isFetching || query.isPending ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading locations…
        </p>
      ) : query.isError ? (
        <p role="alert" className="text-sm text-amber-200">
          Current locations are unavailable. Your account needs store access and the location
          service must be available.
        </p>
      ) : visibleList ? (
        <>
          {visibleList.items.length === 0 ? (
            <p className="text-sm text-muted-foreground">No locations on this page.</p>
          ) : (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {visibleList.items.map((location) => (
                <li
                  key={location.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3"
                >
                  <div className="min-w-0 flex-1 break-words">
                    <p className="font-medium text-foreground">{location.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {location.code} · {location.is_active ? "Active" : "Inactive"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={button}
                      disabled={locked}
                      aria-label={`Rename ${location.name}`}
                      onClick={() => begin("edit", location)}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className={button}
                      disabled={locked}
                      aria-label={`${location.is_active ? "Deactivate" : "Reactivate"} ${location.name}`}
                      onClick={() =>
                        begin(location.is_active ? "deactivate" : "reactivate", location)
                      }
                    >
                      {location.is_active ? "Deactivate" : "Reactivate"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={button}
              disabled={locked || previousCursors.length === 0}
              onClick={() => {
                if (
                  !isCurrentActor() ||
                  busyRef.current ||
                  unknownAttemptRef.current ||
                  previousCursors.length === 0
                )
                  return;
                setCursor(previousCursors.at(-1));
                setPreviousCursors((values) => values.slice(0, -1));
              }}
            >
              Previous page
            </button>
            <button
              type="button"
              className={button}
              disabled={locked || visibleList.complete}
              onClick={() => {
                if (
                  !isCurrentActor() ||
                  busyRef.current ||
                  unknownAttemptRef.current ||
                  !visibleList.next_cursor
                )
                  return;
                setPreviousCursors((values) => [...values, cursor]);
                setCursor(visibleList.next_cursor);
              }}
            >
              More locations
            </button>
            <button
              type="button"
              className={button}
              disabled={locked}
              onClick={() => begin("create")}
            >
              Add a location
            </button>
          </div>
        </>
      ) : null}

      {visibleList && !confirmed && (
        <form
          className="rounded-xl border border-border bg-background/40 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            void review();
          }}
        >
          <h3 className="font-semibold text-foreground">{actionName[operation]}</h3>
          {selected && (
            <p className="mt-1 break-words text-sm text-muted-foreground">
              {selected.name} ({selected.code})
            </p>
          )}
          {operation === "create" && (
            <div className="mt-4">
              <label className="block text-sm text-foreground">
                Location code
                <input
                  className={inputClass}
                  value={code}
                  maxLength={32}
                  disabled={locked}
                  autoComplete="off"
                  onChange={(event) => revise("code", event.target.value)}
                  aria-describedby="stock-location-code-help"
                />
              </label>
              <span
                id="stock-location-code-help"
                className="mt-1 block text-xs text-muted-foreground"
              >
                Lowercase letters, numbers, hyphens or underscores. The code stays with this
                location.
              </span>
            </div>
          )}
          {(operation === "create" || operation === "edit") && (
            <label className="mt-4 block text-sm text-foreground">
              Location name
              <input
                className={inputClass}
                value={name}
                disabled={locked}
                autoComplete="off"
                onChange={(event) => revise("name", event.target.value)}
              />
            </label>
          )}
          {!preview && (
            <button type="submit" className={`${button} mt-4`} disabled={locked}>
              {pending ? "Preparing review…" : "Review change"}
            </button>
          )}
        </form>
      )}
      {preview && (
        <section
          className="rounded-xl border border-emerald-400/30 bg-emerald-500/5 p-4"
          aria-label="Review location change"
        >
          <h3 className="font-semibold text-foreground">{actionName[preview.request.operation]}</h3>
          <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            <dt className="text-muted-foreground">Code</dt>
            <dd className="break-words text-foreground">
              {preview.request.operation === "create"
                ? preview.request.code
                : preview.request.expected.code}
            </dd>
            <dt className="text-muted-foreground">Name</dt>
            <dd className="break-words text-foreground">
              {"name" in preview.request ? preview.request.name : preview.request.expected.name}
            </dd>
            <dt className="text-muted-foreground">Status</dt>
            <dd className="text-foreground">
              {preview.request.operation === "deactivate"
                ? "Inactive"
                : preview.request.operation === "reactivate" ||
                    preview.request.operation === "create"
                  ? "Active"
                  : preview.request.expected.is_active
                    ? "Active"
                    : "Inactive"}
            </dd>
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            This approval changes this location’s details only. Product stock quantities stay the
            same.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={`${button} border-emerald-400/40 bg-emerald-500/10`}
              disabled={pending}
              onClick={() => void confirm()}
            >
              {pending
                ? "Checking result…"
                : uncertain
                  ? "Retry same confirmation"
                  : "Confirm location change"}
            </button>
            {!uncertain && (
              <button
                type="button"
                className={button}
                disabled={pending}
                onClick={() => {
                  if (isCurrentActor() && !busyRef.current && !unknownAttemptRef.current)
                    setPreview(null);
                }}
              >
                Back to details
              </button>
            )}
          </div>
        </section>
      )}
      {confirmed && (
        <section
          className="rounded-xl border border-emerald-400/30 p-4"
          aria-label="Location change receipt"
        >
          <h3 className="font-semibold text-foreground">
            {confirmed.result.already_applied
              ? "Previously recorded change"
              : "Location change recorded"}
          </h3>
          <p className="mt-2 break-words text-sm text-foreground">
            {confirmed.result.receipt.after.name} ({confirmed.result.receipt.after.code}) ·{" "}
            {confirmed.result.receipt.after.is_active ? "Active" : "Inactive"}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            This is the result recorded for your approved change. The location list above is a
            separate current read.
          </p>
          <button
            type="button"
            className={`${button} mt-3`}
            disabled={locked}
            onClick={() => begin("create")}
          >
            Add another location
          </button>
        </section>
      )}
      {message && (
        <p role="alert" className="break-words text-sm text-amber-200">
          {message}
        </p>
      )}
    </section>
  );
}
