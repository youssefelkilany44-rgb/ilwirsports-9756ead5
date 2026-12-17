/**
 * Google Search Console URL Inspection API — on-demand admin check.
 * Returns the indexStatusResult so the UI can show a pass/fail breakdown.
 * Requires the `google_search_console` connector to be linked.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { SITEMAP_BASE_URL } from "@/lib/sitemap-shared";

type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };

export interface UrlInspectionResult {
  ok: boolean;
  status: "ok" | "missing-secret" | "rate-limited" | "error";
  error?: string;
  inspectionUrl?: string;
  indexStatus?: JsonValue;
  mobileUsability?: JsonValue;
  richResults?: JsonValue;
  ampResult?: JsonValue;
}

export const inspectUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ url: z.string().url() }).parse(d))
  .handler(async ({ data, context }): Promise<UrlInspectionResult> => {
    // The role is checked here, on the server, against the caller's own token.
    // The guard this used before only looks for a browser session, which does
    // not exist inside a server function and never tested for the admin role,
    // so the Search Console account was not actually limited to admins.
    const { supabase, userId } = context as unknown as {
      supabase: { rpc(n: string, a: Record<string, unknown>): PromiseLike<{ data: unknown }> };
      userId: string;
    };
    const [admin, superAdmin] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "admin" }),
      supabase.rpc("has_role", { _user_id: userId, _role: "super_admin" }),
    ]);
    if (admin.data !== true && superAdmin.data !== true) {
      return { ok: false, status: "error", error: "Admin access required." };
    }
    const lovableKey = process.env.LOVABLE_API_KEY;
    const gscKey = process.env.GOOGLE_SEARCH_CONSOLE_API_KEY;
    if (!lovableKey || !gscKey)
      return {
        ok: false,
        status: "missing-secret",
        error: "Connect the Google Search Console connector.",
      };

    const siteUrl = SITEMAP_BASE_URL.endsWith("/") ? SITEMAP_BASE_URL : SITEMAP_BASE_URL + "/";
    const r = await fetch(
      "https://connector-gateway.lovable.dev/google_search_console/v1/urlInspection/index:inspect",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lovableKey}`,
          "X-Connection-Api-Key": gscKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ inspectionUrl: data.url, siteUrl }),
      },
    );
    if (r.status === 429)
      return { ok: false, status: "rate-limited", error: "GSC rate limit (429)" };
    if (!r.ok)
      return {
        ok: false,
        status: "error",
        error: `HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`,
      };
    const body = (await r.json()) as { inspectionResult?: Record<string, unknown> };
    const res = (body.inspectionResult ?? {}) as Record<string, unknown>;
    const asJson = (v: unknown) =>
      v == null ? undefined : (JSON.parse(JSON.stringify(v)) as JsonValue);
    return {
      ok: true,
      status: "ok",
      inspectionUrl:
        typeof res.inspectionResultLink === "string"
          ? (res.inspectionResultLink as string)
          : undefined,
      indexStatus: asJson(res.indexStatusResult),
      mobileUsability: asJson(res.mobileUsabilityResult),
      richResults: asJson(res.richResultsResult),
      ampResult: asJson(res.ampResult),
    };
  });
