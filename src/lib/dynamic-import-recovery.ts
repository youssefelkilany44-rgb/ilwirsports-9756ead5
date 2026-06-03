type ImportLoader<T> = () => Promise<T>;

const RELOAD_KEY = "ilwir:dynamic-import-reload";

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

export function recoverFromDynamicImportFailure(error: unknown, source = "unknown"): boolean {
  if (!isDynamicImportFailure(error) || typeof window === "undefined") return false;

  const marker = `${source}:${window.location.pathname}`;
  try {
    if (sessionStorage.getItem(RELOAD_KEY) === marker) return false;
    sessionStorage.setItem(RELOAD_KEY, marker);
  } catch {
    // If storage is blocked, still try the recovery once for this runtime.
  }

  console.info("[dynamic-import] stale preview module detected; reloading once", { source });
  window.location.reload();
  return true;
}

export async function safeClientImport<T>(loader: ImportLoader<T>, source: string): Promise<T | null> {
  try {
    const mod = await loader();
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem(RELOAD_KEY);
      } catch {}
    }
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