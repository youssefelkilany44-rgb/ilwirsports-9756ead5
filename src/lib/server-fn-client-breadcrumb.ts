export type ServerFnClientBreadcrumb = {
  at: string;
  route: string;
  serverFnUrl: string | null;
};

const STORAGE_KEY = "ilwir:last-serverfn-breadcrumb";

let installed = false;
let lastBreadcrumb: ServerFnClientBreadcrumb | null = null;

function currentRoute(): string {
  if (typeof window === "undefined") return "/";
  return `${window.location.pathname}${window.location.search}`;
}

function persist(breadcrumb: ServerFnClientBreadcrumb) {
  lastBreadcrumb = breadcrumb;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(breadcrumb));
  } catch {
    // sessionStorage can be unavailable in restricted browser contexts.
  }
}

export function recordVisitedRoute(route = currentRoute()) {
  if (typeof window === "undefined") return;
  persist({
    at: new Date().toISOString(),
    route,
    serverFnUrl: lastBreadcrumb?.serverFnUrl ?? null,
  });
}

export function installServerFnBreadcrumbs() {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  recordVisitedRoute();

  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/_serverFn/")) {
      persist({ at: new Date().toISOString(), route: currentRoute(), serverFnUrl: url });
    }
    return originalFetch(input, init);
  }) as typeof window.fetch;
}

export function getLastServerFnBreadcrumb(): ServerFnClientBreadcrumb | null {
  if (lastBreadcrumb) return lastBreadcrumb;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ServerFnClientBreadcrumb) : null;
  } catch {
    return null;
  }
}

installServerFnBreadcrumbs();
