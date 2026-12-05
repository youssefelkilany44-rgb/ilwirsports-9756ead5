/**
 * Public error-ingestion endpoint. Two use-cases:
 *  1. Pre-React module-init crashes (bootstrap capture in src/lib/error-capture.ts).
 *  2. Guest / pre-login runtime errors routed here by src/lib/error-reporter.ts
 *     when there is no authenticated session (the browser client can't call
 *     the authenticated RPC without a bearer).
 *
 * Strict Zod allowlist. Fire-and-forget. Uses the new `report_client_occurrence`
 * RPC so grouped totals AND a per-occurrence forensic row are written.
 */
import { createFileRoute } from "@tanstack/react-router";
import { createHash } from "node:crypto";
import { z } from "zod";

// Small in-memory dedupe/rate limit — safe on stateless workers because it's
// per-instance only, and the DB RPC itself does the real dedupe.
const recent = new Map<string, number>();
const DEDUPE_MS = 15_000;

export const Route = createFileRoute("/api/public/log-error")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const recordDrop = async (reason: string, dedupeKey: string) => {
          try {
            const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
            await supabaseAdmin.rpc("record_error_ingest_drop", {
              _reason: reason,
              _dedupe_key: dedupeKey.slice(0, 400),
            } as never);
          } catch {
            /* swallow */
          }
        };

        let body: unknown;
        try {
          body = await request.json();
        } catch {
          await recordDrop("bad_json", "");
          return new Response("Bad request", { status: 400 });
        }
        const parsed = z
          .object({
            source: z.string().max(120).optional(),
            message: z.string().min(1).max(2000),
            stack: z.string().max(8000).optional(),
            url: z.string().max(500).optional(),
            userAgent: z.string().max(500).optional(),
            phase: z.string().max(120).optional(),
            dedupeKey: z.string().max(400).optional(),
            browserInstanceHash: z.string().max(64).optional().nullable(),
            context: z.record(z.string(), z.unknown()).optional(),
          })
          .safeParse(body);
        if (!parsed.success) {
          const preview =
            typeof (body as any)?.dedupeKey === "string"
              ? String((body as any).dedupeKey).slice(0, 200)
              : typeof (body as any)?.source === "string"
                ? `src:${String((body as any).source).slice(0, 100)}`
                : "";
          await recordDrop("validation_failed", preview);
          return new Response("Bad request", { status: 400 });
        }

        const d = parsed.data;
        const source = d.source ?? (d.phase === "runtime" ? "guest-runtime" : "module-init");
        // Never persist a caller-controlled dedupe key verbatim: this endpoint
        // is anonymous, and a chosen key would let anyone aim at (and group
        // with) another client's error group. Scope every public key into the
        // `pub:` namespace, build it from server-trusted fields, and fold a
        // caller-supplied key in only as a salted hash suffix.
        const callerKeyHash = d.dedupeKey
          ? `:${createHash("sha256").update(d.dedupeKey).digest("hex").slice(0, 12)}`
          : "";
        const dedupeKey = `pub:${source}:${d.message.slice(0, 120)}${callerKeyHash}`;

        // Normalize route to pathname only (drop query/hash — may hold PII/tokens).
        let routePath: string | null = null;
        if (d.url) {
          try {
            const u = d.url.startsWith("http") ? new URL(d.url) : new URL(d.url, "https://x");
            routePath = u.pathname.slice(0, 300);
          } catch {
            routePath = d.url.split(/[?#]/)[0].slice(0, 300);
          }
        }

        // Strip sensitive-looking context keys before persisting.
        const SENSITIVE = /pass|token|secret|auth|cookie|bearer|otp|pin|card|cvv|ssn|email|phone/i;
        const safeCtx: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(d.context ?? {})) {
          if (SENSITIVE.test(k)) continue;
          if (typeof v === "string" && v.length > 500) safeCtx[k] = v.slice(0, 500) + "…";
          else if (typeof v === "object" && v !== null) continue;
          else safeCtx[k] = v;
        }

        const now = Date.now();
        const last = recent.get(dedupeKey);
        if (last && now - last < DEDUPE_MS) {
          await recordDrop("rate_limited", dedupeKey);
          return Response.json({ ok: true, deduped: true });
        }
        recent.set(dedupeKey, now);
        if (recent.size > 500) {
          const keys = Array.from(recent.keys()).slice(0, 250);
          for (const k of keys) recent.delete(k);
        }

        try {
          const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
          // Try new occurrence RPC first, fall back to legacy grouped RPC.
          const args = {
            _source: source,
            _message: d.message.slice(0, 2000),
            _stack: d.stack ? d.stack.slice(0, 8000) : null,
            _route: routePath,
            _user_agent: (d.userAgent ?? "browser").slice(0, 200),
            _session_id: null,
            _context: { phase: d.phase ?? null, ...safeCtx } as never,
            _dedupe_key: dedupeKey,
          };
          const { error } = await supabaseAdmin.rpc("report_client_occurrence", {
            ...args,
            _browser_instance_hash: d.browserInstanceHash ?? null,
          } as never);
          if (error) {
            await supabaseAdmin.rpc("report_client_error", args as never);
          }
        } catch (e) {
          console.warn("[log-error] failed to persist", e);
        }

        return Response.json({ ok: true });
      },
    },
  },
});
