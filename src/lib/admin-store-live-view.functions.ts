import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { resolveDeclaredCountry, COUNTRY_AGGREGATE_PRIVACY_MIN } from "@/lib/admin-country-coordinates";

/**
 * Store Live View is an operational, staff-only read of actual tab events.
 * An analytics session_id is a browser-tab identifier, NOT a unique person.
 * Country pins come only from an account's self-declared preferred_country.
 * Nothing here infers a visitor's physical position, requests GPS, or sends PII.
 */
export type StoreLiveCountryPoint = {
  code: string;
  country: string;
  lat: number;
  lng: number;
  sessions30d: number;
  knownAccounts30d: number;
  activeTabs5m: number;
};

export type StoreLiveViewResponse = {
  updatedAt: string;
  activeTabSessions5m: number;
  activeCarts10m: number;
  checkoutEvents10m: number;
  paymentEvents10m: number;
  countryPoints: StoreLiveCountryPoint[];
  locationKnownTabs30d: number;
  locationUnknownTabs30d: number;
  locationState: "available" | "unavailable";
  activePartial: boolean;
  historicalPartial: boolean;
  source: "analytics_events";
};

type EventRow = {
  name: string;
  session_id: string | null;
  user_id: string | null;
  props: Record<string, unknown> | null;
  created_at: string;
};

const FIVE_MINUTES = 5 * 60_000;
const TEN_MINUTES = 10 * 60_000;
const THIRTY_DAYS = 30 * 86400_000;
const ACTIVE_LIMIT = 4000;
const HISTORY_LIMIT = 2000;

function isLiveStoreEvent(event: EventRow): boolean {
  return event.props?.mode === "real" || event.props?.mode === "live";
}

export function summarizeLiveTabs(
  events: EventRow[],
  currentMs: number,
): { activeTabSessions5m: number; activeCarts10m: number } {
  const tabs = new Set<string>();
  const carts = new Set<string>();
  for (const event of events) {
    if (!isLiveStoreEvent(event) || !event.session_id) continue;
    const ts = Date.parse(event.created_at);
    if (!Number.isFinite(ts) || ts > currentMs + 60_000) continue;
    if (ts >= currentMs - FIVE_MINUTES) tabs.add(event.session_id);
    if (event.name === "cart_add" && ts >= currentMs - TEN_MINUTES) carts.add(event.session_id);
  }
  return { activeTabSessions5m: tabs.size, activeCarts10m: carts.size };
}

export const getStoreLiveView = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<StoreLiveViewResponse> => {
    const { supabase, userId } = context as any;
    // Only admins may inspect aggregate visitor telemetry; no public RPC.
    const { data: admin, error: roleError } = await supabase.rpc("has_role", {
      _user_id: userId, _role: "admin",
    });
    if (roleError || !admin) throw new Error("Forbidden");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = Date.now();
    const since10m = new Date(now - TEN_MINUTES).toISOString();
    const since30d = new Date(now - THIRTY_DAYS).toISOString();
    const [activeRead, historyRead, moneyRead] = await Promise.all([
      supabaseAdmin.from("analytics_events")
        .select("name,session_id,user_id,props,created_at", { count: "exact" })
        .in("name", ["store_presence", "store_view", "product_view", "cart_add"])
        .gte("created_at", since10m)
        .order("created_at", { ascending: false })
        .limit(ACTIVE_LIMIT),
      supabaseAdmin.from("analytics_events")
        .select("name,session_id,user_id,props,created_at", { count: "exact" })
        .in("name", ["store_view", "product_view", "cart_add"])
        .gte("created_at", since30d)
        .order("created_at", { ascending: false })
        .limit(HISTORY_LIMIT),
      supabaseAdmin.from("store_events")
        .select("id,event,mode,created_at", { count: "exact" })
        .in("event", ["checkout_start", "payment_success"])
        .gte("created_at", since10m)
        .order("created_at", { ascending: false })
        .limit(ACTIVE_LIMIT),
    ]);
    if (activeRead.error || !activeRead.data || activeRead.count === null) {
      throw new Error("Live tab activity is unavailable; no visitor count can be shown.");
    }
    if (historyRead.error || !historyRead.data || historyRead.count === null) {
      throw new Error("Country source events are unavailable; no location is invented.");
    }
    if (moneyRead.error || !moneyRead.data || moneyRead.count === null) {
      throw new Error("Store payment-event counts unavailable.");
    }
    const active = (activeRead.data as EventRow[]).filter(isLiveStoreEvent);
    const historical = (historyRead.data as EventRow[]).filter(isLiveStoreEvent);
    const tabs = summarizeLiveTabs(active, now);
    const money = (moneyRead.data as any[]).filter((row) => row.mode === "live");
    const uniqueIds = [...new Set(historical.map((row) => row.user_id).filter((id): id is string => typeof id === "string"))];

    // Location enrichment is optional: never expose IDs, preferred_country by
    // individual, or the event timestamp/route together with a country.
    const preferredByAccount = new Map<string, string>();
    let locationState: StoreLiveViewResponse["locationState"] = "available";
    for (let i = 0; i < uniqueIds.length; i += 150) {
      const batch = uniqueIds.slice(i, i + 150);
      const [result, classification] = await Promise.all([
        supabaseAdmin.from("profiles_private")
          .select("id,preferred_country")
          .in("id", batch),
        supabaseAdmin.from("account_classifications")
          .select("user_id,account_kind")
          .in("user_id", batch),
      ]);
      if (result.error || !result.data || classification.error || !classification.data) {
        locationState = "unavailable";
        preferredByAccount.clear();
        break;
      }
      const eligible = new Set(classification.data
        .filter((entry) => entry.account_kind === "real")
        .map((entry) => entry.user_id));
      for (const profile of result.data) {
        if (eligible.has(profile.id) && profile.preferred_country) {
          preferredByAccount.set(profile.id, profile.preferred_country);
        }
      }
    }

    const groups = new Map<string, {
      anchor: NonNullable<ReturnType<typeof resolveDeclaredCountry>>;
      accounts: Set<string>;
      sessions: Set<string>;
      active: Set<string>;
    }>();
    const seenKnown = new Set<string>();
    const seenUnknown = new Set<string>();
    if (locationState === "available") {
      for (const event of historical) {
        if (!event.session_id) continue;
        const anchor = resolveDeclaredCountry(preferredByAccount.get(event.user_id ?? "") ?? null);
        if (!anchor || !event.user_id) {
          seenUnknown.add(event.session_id);
          continue;
        }
        seenKnown.add(event.session_id);
        let group = groups.get(anchor.code);
        if (!group) {
          group = { anchor, accounts: new Set(), sessions: new Set(), active: new Set() };
          groups.set(anchor.code, group);
        }
        group.accounts.add(event.user_id);
        group.sessions.add(event.session_id);
        if (Date.parse(event.created_at) >= now - FIVE_MINUTES) group.active.add(event.session_id);
      }
    }
    for (const session of seenKnown) seenUnknown.delete(session);

    // A country pin needs >=3 DISTINCT authenticated accounts, not >=3 tabs
    // from one person. Showcase can enforce a higher threshold separately.
    const countryPoints = [...groups.values()]
      .filter((group) => group.accounts.size >= COUNTRY_AGGREGATE_PRIVACY_MIN)
      .map((group): StoreLiveCountryPoint => ({
        ...group.anchor,
        sessions30d: group.sessions.size,
        knownAccounts30d: group.accounts.size,
        activeTabs5m: group.active.size,
      }))
      .sort((a, b) => b.sessions30d - a.sessions30d);

    return {
      updatedAt: new Date(now).toISOString(),
      ...tabs,
      checkoutEvents10m: money.filter((row) => row.event === "checkout_start").length,
      paymentEvents10m: money.filter((row) => row.event === "payment_success").length,
      countryPoints,
      locationKnownTabs30d: locationState === "available" ? seenKnown.size : 0,
      locationUnknownTabs30d: locationState === "available" ? seenUnknown.size : 0,
      locationState,
      activePartial: activeRead.count > activeRead.data.length || moneyRead.count > moneyRead.data.length,
      historicalPartial: historyRead.count > historyRead.data.length,
      source: "analytics_events",
    };
  });
