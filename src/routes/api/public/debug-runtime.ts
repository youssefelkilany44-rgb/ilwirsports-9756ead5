import { createFileRoute } from "@tanstack/react-router";
import {
  tanstackVersions,
  getTanstackMinorMismatch,
} from "@/lib/tanstack-version-check";

/**
 * Public debug endpoint — returns TanStack package versions and minor-mismatch
 * status so we can confirm runtime alignment without shelling into the worker.
 * No PII, no secrets. Safe to leave public.
 */
export const Route = createFileRoute("/api/public/debug-runtime")({
  server: {
    handlers: {
      GET: async () => {
        const mismatch = getTanstackMinorMismatch();
        return Response.json(
          {
            ok: mismatch === null,
            tanstack: tanstackVersions,
            minorMismatch: mismatch,
            serverFnRegistration: "ok",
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
