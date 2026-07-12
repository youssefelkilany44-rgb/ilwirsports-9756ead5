import { createFileRoute } from "@tanstack/react-router";
import {
  tanstackVersions,
  getTanstackMinorMismatch,
  getTanstackRuntimePreflight,
} from "@/lib/tanstack-version-check";

type CriticalServerFn = {
  name: string;
  file: string;
  exportName: string;
  method: "GET";
  data?: unknown;
  probe: boolean;
};

const CRITICAL_SERVER_FNS: CriticalServerFn[] = [
  {
    name: "getIdentity",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    exportName: "getIdentity_createServerFn_handler",
    method: "GET",
    probe: false,
  },
  {
    name: "getPlanCompletions",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    exportName: "getPlanCompletions_createServerFn_handler",
    method: "GET",
    probe: true,
  },
  {
    name: "getXpFeedPage",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    exportName: "getXpFeedPage_createServerFn_handler",
    method: "GET",
    data: { cursor: null, limit: 1, reasons: null, sort: "newest" },
    probe: true,
  },
  {
    name: "getAiIdentityPlan",
    file: "/src/lib/profile.functions.ts?tss-serverfn-split",
    exportName: "getAiIdentityPlan_createServerFn_handler",
    method: "GET",
    probe: false,
  },
];

function encodeServerFnId(file: string, exportName: string): string {
  const json = JSON.stringify({ file, export: exportName });
  const b64 = btoa(json);
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function seroval(value: unknown, ids = { next: 0 }): any {
  if (value === null || value === undefined) return { t: 2, s: 0 };
  if (typeof value === "number") return { t: 0, s: value };
  if (typeof value === "string") return { t: 1, s: value };
  if (typeof value === "boolean") return { t: 3, s: value ? 1 : 0 };
  if (Array.isArray(value)) return { t: 7, i: ids.next++, a: value.map((v) => seroval(v, ids)) };
  if (typeof value === "object") {
    const id = ids.next++;
    const entries = Object.entries(value as Record<string, unknown>);
    return {
      t: 10,
      i: id,
      p: { k: entries.map(([k]) => k), v: entries.map(([, v]) => seroval(v, ids)) },
      o: 0,
    };
  }
  return { t: 2, s: 0 };
}

function payloadQuery(data: unknown): string {
  const payload = JSON.stringify({ t: seroval({ data }), f: 63, m: [] });
  return `payload=${encodeURIComponent(payload)}`;
}

async function probeServerFn(request: Request, fn: CriticalServerFn) {
  const url = new URL(request.url);
  url.pathname = `/_serverFn/${encodeServerFnId(fn.file, fn.exportName)}`;
  url.search = fn.data === undefined ? "" : payloadQuery(fn.data);
  const headers = new Headers({
    accept: "application/json",
    "x-tsr-serverfn": "true",
  });
  const auth = request.headers.get("authorization");
  if (auth) headers.set("authorization", auth);

  try {
    const response = await fetch(url, { method: fn.method, headers });
    const failed = response.status >= 500;
    const body = failed ? (await response.text().catch(() => "")).slice(0, 500) : undefined;
    return {
      name: fn.name,
      probed: true,
      ok: !failed,
      status: response.status,
      healthyMeaning:
        response.status === 200
          ? "returned data"
          : "dispatcher resolved; auth or app-level status may still apply",
      body,
    };
  } catch (error) {
    return {
      name: fn.name,
      probed: true,
      ok: false,
      status: 0,
      healthyMeaning: "probe request failed before reaching the dispatcher",
      body: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
    };
  }
}

/**
 * Public debug endpoint — returns TanStack package versions and minor-mismatch
 * status so we can confirm runtime alignment without shelling into the worker.
 * No PII, no secrets. Safe to leave public.
 */
export const Route = createFileRoute("/api/public/debug-runtime")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const mismatch = getTanstackMinorMismatch();
        const preflight = getTanstackRuntimePreflight();
        const probeResults = await Promise.all(
          CRITICAL_SERVER_FNS.map((fn) =>
            fn.probe
              ? probeServerFn(request, fn)
              : Promise.resolve({
                  name: fn.name,
                  probed: false,
                  ok: true,
                  status: null,
                  healthyMeaning: "registered for critical-profile health inventory",
                }),
          ),
        );
        return Response.json(
          {
            ok: mismatch === null && preflight.ok && probeResults.every((p) => p.ok),
            tanstack: tanstackVersions,
            minorMismatch: mismatch,
            startupPreflight: preflight,
            criticalServerFns: probeResults,
            timestamp: new Date().toISOString(),
          },
          {
            headers: { "cache-control": "no-store" },
          },
        );
      },
    },
  },
});
