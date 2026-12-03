import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isSearchCrawlerUserAgent } from "@/lib/location";

/**
 * Resolve country + city from the incoming request headers.
 * Cloudflare Workers inject `cf-ipcountry` / `cf-ipcity`; some hosts use
 * `x-vercel-ip-country` / `x-vercel-ip-city`.
 * Search engine crawlers always resolve to MY so SEO JSON-LD stays in MYR.
 */
export const resolveLocationFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const req = getRequest();
    const headers = req?.headers;
    if (!headers)
      return { country: null as string | null, city: null as string | null, source: "ip" as const };
    if (isSearchCrawlerUserAgent(headers.get("user-agent"))) {
      return { country: "MY", city: null as string | null, source: "ip" as const };
    }
    const cc =
      headers.get("cf-ipcountry") ||
      headers.get("x-vercel-ip-country") ||
      headers.get("x-country") ||
      null;
    // Edge city is free-text from the CDN — normalise before use.
    const rawCity =
      headers.get("cf-ipcity") || headers.get("x-vercel-ip-city") || null;
    const city = rawCity ? decodeURIComponent(rawCity).trim().slice(0, 80) || null : null;
    if (!cc || cc === "XX" || cc === "T1") {
      return { country: null as string | null, city, source: "ip" as const };
    }
    return { country: cc.toUpperCase(), city, source: "ip" as const };
  } catch {
    return { country: null as string | null, city: null as string | null, source: "ip" as const };
  }
});

/**
 * Silent edge-city backfill: on app boot (authed users only), if the profile's
 * `city` is empty AND the edge reports a city, fill it in the background.
 * Never overwrites a user-set value; never throws into the UI path.
 */
export const autoBackfillCityFromEdgeFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const { userId } = context as any;
      const req = getRequest();
      const rawCity =
        req?.headers?.get("cf-ipcity") || req?.headers?.get("x-vercel-ip-city") || null;
      const detected = rawCity ? decodeURIComponent(rawCity).trim().slice(0, 80) : "";
      if (!detected) return { ok: false as const, reason: "no_edge_city" as const };

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: row } = await supabaseAdmin
        .from("profiles")
        .select("city")
        .eq("id", userId)
        .maybeSingle();
      if (!row) return { ok: false as const, reason: "no_profile" as const };
      if ((row.city ?? "").trim()) return { ok: false as const, reason: "already_set" as const };

      const { error } = await supabaseAdmin
        .from("profiles")
        .update({ city: detected } as never)
        .eq("id", userId);
      if (error) return { ok: false as const, reason: "update_failed" as const };
      return { ok: true as const, city: detected };
    } catch (e) {
      console.warn("[autoBackfillCityFromEdge] non-critical", (e as Error).message);
      return { ok: false as const, reason: "error" as const };
    }
  });

const SetRegionInput = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
  city: z.string().min(1).max(80).nullable().optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});

export const setRegionFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SetRegionInput.parse(d))
  .middleware([requireSupabaseAuth])
  .handler(async ({ context, data }) => {
    const { supabase, userId } = context as any;
    const { error } = await supabase
      .from("profiles_private")
      .update({
        preferred_country: data.country,
        preferred_city: data.city ?? null,
        preferred_currency: data.currency ?? null,
        location_source: "user",
      })
      .eq("id", userId);
    if (error) {
      console.error("[setRegionFn]", error);
      throw new Error("Could not save region.");
    }
    return { ok: true };
  });

const EMPTY_REGION = {
  country: null as string | null,
  city: null as string | null,
  currency: null as string | null,
  source: null as string | null,
};

export const getMyRegionFn = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const req = getRequest();
    const authHeader = req?.headers?.get("authorization") ?? "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return EMPTY_REGION;

    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return EMPTY_REGION;

    const sb = createClient(url, key, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userRes } = await sb.auth.getUser();
    const userId = userRes?.user?.id;
    if (!userId) return EMPTY_REGION;

    const { data } = await sb
      .from("profiles_private")
      .select("preferred_country,preferred_city,preferred_currency,location_source")
      .eq("id", userId)
      .maybeSingle();
    return {
      country: (data?.preferred_country as string | null) ?? null,
      city: (data?.preferred_city as string | null) ?? null,
      currency: (data?.preferred_currency as string | null) ?? null,
      source: (data?.location_source as string | null) ?? null,
    };
  } catch (err) {
    console.error("[getMyRegionFn]", err);
    return EMPTY_REGION;
  }
});

const CountryProfileInput = z.object({
  country: z.string().regex(/^[A-Z]{2}$/),
});

export const getCountryProfileFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => CountryProfileInput.parse(d))
  .handler(async ({ data }) => {
    // Use the publishable client — country_sports has a public read policy.
    const { createClient } = await import("@supabase/supabase-js");
    const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) return null;
    const sb = createClient(url, key);
    const { data: row } = await sb
      .from("country_sports")
      .select("country,name,top_sports,currency,default_city")
      .eq("country", data.country)
      .maybeSingle();
    return row;
  });

export const listCountriesFn = createServerFn({ method: "GET" }).handler(async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  type CountryRow = {
    country: string;
    name: string;
    currency: string;
    default_city: string | null;
    top_sports: string[] | null;
  };
  if (!url || !key) {
    console.error("[listCountriesFn] Missing SUPABASE_URL or PUBLISHABLE_KEY env");
    return { countries: [] as CountryRow[] };
  }
  const sb = createClient(url, key);
  const { data, error } = await sb
    .from("country_sports")
    .select("country,name,currency,default_city,top_sports")
    .order("name");
  if (error) {
    console.error("[listCountriesFn] query error:", error.message, error.code, error.hint);
  }
  const rows = (data ?? []) as CountryRow[];
  if (rows.length === 0) {
    // Regression alarm: publishable-key reads should never return zero countries.
    // Most common cause: missing GRANT SELECT ON public.country_sports TO anon.
    const keyTail = key ? key.slice(-8) : "n/a";
    let userCtx = "anon";
    try {
      const req = getRequest();
      const auth = req?.headers?.get("authorization") ?? "";
      userCtx = auth.startsWith("Bearer ") ? `bearer:${auth.slice(7, 15)}…` : "anon";
    } catch {
      /* noop */
    }
    console.error(
      `[listCountriesFn] REGRESSION: zero countries returned via publishable key — check anon GRANT and RLS on country_sports (keyTail=…${keyTail}, user=${userCtx}, errCode=${error?.code ?? "none"})`,
    );
  }
  return { countries: rows };
});
