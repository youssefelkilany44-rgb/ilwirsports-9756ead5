import { eligibleWebVitalsPath, projectWebVital, type WebVitalEvent } from "./web-vitals-contract";

export type VitalsBoundary = {
  pathname: string;
  authConfirmed: boolean;
  actorRevision: number;
  userId: string | null;
  sessionUserId: string | null;
  consent: "granted" | "denied" | "unset" | "unavailable";
};
type MetricCallback = (metric: unknown) => void;
export type StandardWebVitals = {
  onLCP: (
    callback: MetricCallback,
    options: { reportAllChanges: false; reportSoftNavs: false },
  ) => void;
  onINP: (
    callback: MetricCallback,
    options: { reportAllChanges: false; reportSoftNavs: false },
  ) => void;
  onCLS: (
    callback: MetricCallback,
    options: { reportAllChanges: false; reportSoftNavs: false },
  ) => void;
};
type Phase = "waiting" | "loading" | "active" | "closed";
type Actor = Pick<VitalsBoundary, "userId" | "actorRevision">;

/**
 * One controller per browser document, supplied with the existing analytics adapter.
 * The official web-vitals callbacks retain page-lifetime observers and have no disposer.
 * Closing removes our subscription and permanently gates callbacks; it does not claim
 * to disconnect vendor observers. Never restart this controller on a route/effect replay.
 */
export function createPublicDocumentVitals<Context extends object>(input: {
  documentPath: string;
  initialWidth: number;
  readBoundary: () => VitalsBoundary;
  subscribe: (check: (change?: { restoredWidth: number }) => void) => () => void;
  captureContext: () => Readonly<Context>;
  load: () => Promise<StandardWebVitals>;
  emit: (sample: WebVitalEvent, context: Readonly<Context>) => void | Promise<void>;
}) {
  let phase: Phase = "waiting";
  let actor: Actor | null = null;
  let context: Readonly<Context> | null = null;
  let unsubscribe: (() => void) | null = null;
  let loadingStarted = false;
  let viewportWidth = input.initialWidth;
  let restoredVisit = false;
  const isClosed = () => phase === "closed";
  // Only scalar copies are retained; bfcache visits cannot grow this cache indefinitely.
  const lastValues = new Map<string, number>();
  const close = () => {
    if (phase === "closed") return;
    phase = "closed";
    lastValues.clear();
    const release = unsubscribe;
    unsubscribe = null;
    context = null;
    try {
      release?.();
    } catch {
      /* Optional measurement must not break navigation. */
    }
  };
  const boundary = (): VitalsBoundary | null => {
    if (phase === "closed") return null;
    let current: VitalsBoundary;
    try {
      current = input.readBoundary();
    } catch {
      close();
      return null;
    }
    if (
      current.consent !== "granted" ||
      !eligibleWebVitalsPath(current.pathname) ||
      (!actor && current.pathname !== input.documentPath)
    ) {
      close();
      return null;
    }
    if (!current.authConfirmed) {
      if (actor) close();
      return null;
    }
    if (
      !Number.isSafeInteger(current.actorRevision) ||
      current.actorRevision < 0 ||
      current.userId !== current.sessionUserId ||
      (current.userId !== null && (typeof current.userId !== "string" || !current.userId))
    ) {
      close();
      return null;
    }
    if (
      actor &&
      (actor.actorRevision !== current.actorRevision || actor.userId !== current.userId)
    ) {
      close();
      return null;
    }
    return current;
  };
  const report: MetricCallback = (metric) => {
    if (phase !== "active" || !boundary() || !context) return;
    const sample = projectWebVital(metric, viewportWidth);
    if (!sample || (sample.navigation_type === "back-forward-cache") !== restoredVisit) return;
    const key = sample.metric + ":" + sample.sample_id;
    if (lastValues.get(key) === sample.value) return;
    try {
      // The sink owns persistence/flush and must recheck the captured account at actual emission.
      const result = input.emit(sample, context);
      Promise.resolve(result).catch(() => undefined);
      lastValues.delete(key);
      lastValues.set(key, sample.value);
      if (lastValues.size > 128) lastValues.delete(lastValues.keys().next().value!);
    } catch {
      /* No fabricated success metric or recursive telemetry on failure. */
    }
  };
  const start = async () => {
    const current = boundary();
    if (!current || loadingStarted) return;
    actor = { userId: current.userId, actorRevision: current.actorRevision };
    loadingStarted = true;
    phase = "loading";
    try {
      context = Object.freeze({ ...input.captureContext() });
      if (!boundary()) return;
      const library = await input.load();
      if (!boundary()) return;
      phase = "active";
      const options = { reportAllChanges: false, reportSoftNavs: false } as const;
      library.onLCP(report, options);
      if (boundary()) library.onINP(report, options);
      if (boundary()) library.onCLS(report, options);
    } catch {
      close();
    }
  };
  const check = (change?: { restoredWidth: number }) => {
    if (change) {
      if (
        phase !== "active" ||
        !boundary() ||
        !Number.isFinite(change.restoredWidth) ||
        change.restoredWidth <= 0
      ) {
        close();
        return;
      }
      try {
        // The adapter receives pageshow before vendor observers, and supplies this visit\'s width.
        context = Object.freeze({ ...input.captureContext() });
        viewportWidth = change.restoredWidth;
        restoredVisit = true;
        lastValues.clear();
      } catch {
        close();
      }
    }
    void start();
  };
  if (
    !eligibleWebVitalsPath(input.documentPath) ||
    !Number.isFinite(input.initialWidth) ||
    input.initialWidth <= 0
  ) {
    close();
  } else {
    // Subscribe before the async import so A-B-A cannot disappear between snapshots.
    try {
      const release = input.subscribe(check);
      if (isClosed()) release();
      else unsubscribe = release;
      void start();
    } catch {
      close();
    }
  }
  return { dispose: close, getState: (): Phase => phase };
}
