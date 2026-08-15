/**
 * Dev-only Prayer Sync Health panel.
 *
 * Renders a small floating widget that:
 *  1. Verifies the saved Deen prayer location (`ilwir-deen-coords` in
 *     localStorage) rehydrates correctly across simulated reloads.
 *  2. Verifies the prayer-times query is currently in a `success` state.
 *  3. Provides a "Simulate reload" button that re-reads localStorage and
 *     forces a query refetch — mimicking a hard browser refresh without
 *     leaving the route.
 *
 * Mounted only under `import.meta.env.DEV` — never ships to production.
 */
import { useEffect, useState } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useI18n } from "@/lib/i18n";

const COORDS_KEY = "ilwir-deen-coords";

type Status = "ok" | "warn" | "fail";

function readCoords(): { lat: number; lng: number } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(COORDS_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw);
    if (typeof v?.lat === "number" && typeof v?.lng === "number") return v;
  } catch {
    /* ignore */
  }
  return null;
}

export function PrayerSyncHealthPanel({
  query,
  onSimulateReload,
}: {
  query: Pick<UseQueryResult<unknown>, "status" | "fetchStatus" | "refetch" | "dataUpdatedAt">;
  onSimulateReload: () => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(readCoords);
  const [reloadCount, setReloadCount] = useState(0);
  const [lastReloadAt, setLastReloadAt] = useState<number | null>(null);

  // Re-read storage whenever this panel re-opens, so it reflects edits made
  // via the Deen tab UI itself.
  useEffect(() => {
    if (!open) return;
    setCoords(readCoords());
  }, [open, reloadCount]);

  if (!import.meta.env.DEV) return null;

  const coordsStatus: Status = coords ? "ok" : "warn";
  const queryStatus: Status =
    query.status === "success"
      ? "ok"
      : query.status === "error"
        ? "fail"
        : coords
          ? "warn"
          : "warn";

  const simulateReload = () => {
    // Mirror a hard reload: re-read coords from storage and force a refetch.
    const next = readCoords();
    setCoords(next);
    setReloadCount((n) => n + 1);
    setLastReloadAt(Date.now());
    onSimulateReload();
    void query.refetch();
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-4 left-4 z-[9998] rounded-full border border-emerald-900/40 bg-black/70 px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-emerald-200 shadow-lg backdrop-blur"
        aria-label={t("deen.sync.openPanel")}
      >
        🕋 {t("deen.sync.prayerSync")}
      </button>
    );
  }

  return (
    <div
      role="region"
      aria-label={t("deen.sync.healthDevOnly")}
      className="fixed bottom-4 left-4 z-[9998] w-72 rounded-xl border border-emerald-900/50 bg-black/85 p-3 font-mono text-[10px] text-emerald-100 shadow-xl backdrop-blur"
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="font-semibold uppercase tracking-[0.18em] text-emerald-300/70">
          {t("deen.sync.prayerSyncDev")}
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-emerald-200/70 hover:text-emerald-50"
          aria-label={t("deen.sync.closePanel")}
        >
          ×
        </button>
      </div>

      <Row label={t("deen.sync.savedCoords")} status={coordsStatus}>
        {coords ? `${coords.lat.toFixed(3)}, ${coords.lng.toFixed(3)}` : t("deen.sync.noneWillPrompt")}
      </Row>
      <Row label={t("deen.sync.storageKey")} status="ok">
        <span className="text-emerald-200/60">{COORDS_KEY}</span>
      </Row>
      <Row label={t("deen.sync.queryStatus")} status={queryStatus}>
        {query.status} · {query.fetchStatus}
      </Row>
      <Row label={t("deen.sync.lastData")} status={query.dataUpdatedAt ? "ok" : "warn"}>
        {query.dataUpdatedAt ? new Date(query.dataUpdatedAt).toLocaleTimeString() : "—"}
      </Row>
      <Row label={t("deen.sync.simReloads")} status="ok">
        {reloadCount}
        {lastReloadAt ? ` · ${new Date(lastReloadAt).toLocaleTimeString()}` : ""}
      </Row>

      <button
        type="button"
        onClick={simulateReload}
        className="mt-2 w-full rounded-md border border-emerald-400/40 bg-emerald-900/30 px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-100 hover:bg-emerald-900/50"
      >
        {t("deen.sync.simulateReload")}
      </button>
      <p className="mt-1 text-[9px] leading-relaxed text-emerald-200/50">
        {t("deen.sync.description", { key: COORDS_KEY })} <span className="text-emerald-300">{t("deen.sync.ok")}</span>.
      </p>
    </div>
  );
}

function Row({
  label,
  status,
  children,
}: {
  label: string;
  status: Status;
  children: React.ReactNode;
}) {
  const dot =
    status === "ok" ? "bg-emerald-400" : status === "warn" ? "bg-amber-400" : "bg-red-500";
  return (
    <div className="flex items-center justify-between gap-2 border-b border-emerald-900/30 py-1 last:border-b-0">
      <span className="flex items-center gap-1.5 text-emerald-200/70">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dot}`} aria-hidden />
        {label}
      </span>
      <span className="truncate text-right text-emerald-50">{children}</span>
    </div>
  );
}
