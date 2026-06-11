type ImportLoader<T> = () => Promise<T>;

const RELOAD_KEY = "ilwir:dynamic-import-reload";
// Counter (per session) of how many consecutive auto-reloads we've performed
// while still failing to load chunks. Once it exceeds MAX_RELOADS we stop
// the loop and surface a manual "Please refresh" screen instead.
const RELOAD_COUNT_KEY = "ilwir:dynamic-import-reload-count";
const MAX_RELOADS = 2;

function readReloadCount(): number {
  try {
    const v = Number(sessionStorage.getItem(RELOAD_COUNT_KEY) ?? "0");
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

function writeReloadCount(n: number) {
  try {
    sessionStorage.setItem(RELOAD_COUNT_KEY, String(n));
  } catch {}
}

function clearReloadState() {
  try {
    sessionStorage.removeItem(RELOAD_KEY);
    sessionStorage.removeItem(RELOAD_COUNT_KEY);
  } catch {}
}

export function isDynamicImportFailure(error: unknown): boolean {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : String((error as { message?: unknown } | null)?.message ?? error ?? "");

  return (
    /failed to fetch dynamically imported module/i.test(message) ||
    /error loading dynamically imported module/i.test(message) ||
    /importing a module script failed/i.test(message) ||
    /dynamically imported module/i.test(message)
  );
}

function showManualRefreshScreen() {
  if (typeof document === "undefined") return;
  if (document.getElementById("ilwir-manual-refresh")) return;
  const root = document.createElement("div");
  root.id = "ilwir-manual-refresh";
  root.setAttribute("role", "alert");
  root.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;background:#0b0b0e;color:#f6f5f1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:24px;text-align:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;";
  root.innerHTML = `
    <div style="max-width:380px">
      <h1 style="font-size:22px;font-weight:700;margin:0 0 8px">A new version is available</h1>
      <p style="font-size:15px;line-height:1.5;color:#bdbcb6;margin:0 0 20px">
        We couldn't load the latest update automatically. Please refresh the page to continue.
      </p>
      <button id="ilwir-manual-refresh-btn"
        style="min-height:44px;padding:0 20px;border-radius:9999px;border:0;background:#f6f5f1;color:#0b0b0e;font-weight:700;font-size:14px;letter-spacing:.04em;text-transform:uppercase;cursor:pointer">
        Refresh now
      </button>
    </div>`;
  document.body.appendChild(root);
  root.querySelector("#ilwir-manual-refresh-btn")?.addEventListener("click", () => {
    clearReloadState();
    window.location.reload();
  });
}

function reportChunkLoadError(error: unknown, source: string, reloadCount: number) {
  void import("@/lib/error-reporter")
    .then(({ reportClientError }) =>
      reportClientError({
        source: "chunk-load",
        message: `ChunkLoadError on route ${
          typeof window !== "undefined" ? window.location.pathname : "unknown"
        }: ${error instanceof Error ? error.message : String(error)}`,
        stack: error instanceof Error ? error.stack ?? null : null,
        route: typeof window !== "undefined" ? window.location.pathname : null,
        url: typeof window !== "undefined" ? window.location.href : null,
        context: {
          recoverySource: source,
          reloadCount,
        },
      } as Parameters<typeof reportClientError>[0]),
    )
    .catch(() => {});
}

export function recoverFromDynamicImportFailure(error: unknown, source = "unknown"): boolean {
  if (!isDynamicImportFailure(error) || typeof window === "undefined") return false;

  const marker = `${source}:${window.location.pathname}`;
  const currentCount = readReloadCount();

  // 1. Report BEFORE any reload so the server keeps a breadcrumb even if the
  //    next page load never succeeds.
  reportChunkLoadError(error, source, currentCount);

  // 2. If we've already auto-reloaded MAX_RELOADS times in a row, stop the
  //    loop and ask the user to refresh manually.
  if (currentCount >= MAX_RELOADS) {
    showManualRefreshScreen();
    return true;
  }

  // 3. Prevent double-firing within the same runtime for the same marker.
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === marker) return false;
    sessionStorage.setItem(RELOAD_KEY, marker);
  } catch {}

  // 4. Increment the counter so the next failure knows this is attempt N+1.
  writeReloadCount(currentCount + 1);

  // 5. Show a brief toast 500ms before reload so the user understands the flash.
  void import("sonner")
    .then(({ toast }) =>
      toast("New version available — tap to refresh", {
        duration: 1500,
        action: {
          label: "Refresh",
          onClick: () => window.location.reload(),
        },
      }),
    )
    .catch(() => {});

  console.info("[dynamic-import] stale chunk detected; reloading", {
    source,
    attempt: currentCount + 1,
  });
  window.setTimeout(() => window.location.reload(), 500);
  return true;
}

export async function safeClientImport<T>(loader: ImportLoader<T>, source: string): Promise<T | null> {
  try {
    const mod = await loader();
    // Successful import → clear the reload counter so a future stale-chunk
    // event starts fresh from attempt 1.
    if (typeof window !== "undefined") clearReloadState();
    return mod;
  } catch (error) {
    if (recoverFromDynamicImportFailure(error, source)) return null;
    throw error;
  }
}

export function installDynamicImportRecovery() {
  if (typeof window === "undefined") return () => {};

  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    if (recoverFromDynamicImportFailure(event.reason, "unhandled-rejection")) {
      event.preventDefault();
    }
  };
  const onError = (event: ErrorEvent) => {
    recoverFromDynamicImportFailure(event.error ?? event.message, "window-error");
  };

  window.addEventListener("unhandledrejection", onUnhandledRejection);
  window.addEventListener("error", onError);
  return () => {
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    window.removeEventListener("error", onError);
  };
}
