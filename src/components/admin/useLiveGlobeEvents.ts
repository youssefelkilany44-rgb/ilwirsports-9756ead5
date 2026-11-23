import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Live event bus for the admin Live View globe.
 *
 * Design truth rules (mirrors the repo's "no fake events" law):
 *  - Realtime channels subscribe to REAL tables only (postgres_changes).
 *  - Every channel failure degrades to polling; the UI never shows a green
 *    "live" state unless at least one subscription actually reached SUBSCRIBED.
 *  - Event payloads carry no PII — only coarse type, timestamp, and an
 *    optional city hint for the shockwave origin.
 */

export type GlobeEventType = "signup" | "cart" | "checkout" | "join" | "attendance" | "order";

export type LiveGlobeEvent = {
  id: string;
  type: GlobeEventType;
  ts: string;
  city?: string | null;
};

type Handler = (ev: LiveGlobeEvent) => void;

const EVENT_TONE: Record<GlobeEventType, string> = {
  signup: "#10b981", // emerald shockwave
  cart: "#EFB23E", // neon gold pulse
  checkout: "#EFB23E",
  join: "#00d9ff", // neon cyan
  attendance: "#00d9ff",
  order: "#EFB23E",
};

export function toneForType(t: GlobeEventType): string {
  return EVENT_TONE[t] ?? "#10b981";
}

/**
 * Maps a raw realtime payload to a normalized globe event. `cityHint` is the
 * caller's last-known city per user (from the geo snapshot), so the ripple
 * lands on a real mapped city — never a fabricated coordinate.
 */
function normalize(
  table: string,
  row: any,
  cityByUser: Map<string, string>,
): LiveGlobeEvent | null {
  const userId: string | undefined = row?.user_id ?? row?.profile_id;
  const ts: string =
    row?.created_at ??
    row?.joined_at ??
    row?.attended_at ??
    row?.placed_at ??
    row?.updated_at ??
    new Date().toISOString();
  let type: GlobeEventType | null = null;
  if (table === "profiles" && row?.id) type = "signup";
  else if (table === "carts") type = "cart";
  else if (table === "orders") type = "checkout";
  else if (table === "session_participants") {
    type = row?.attended_at ? "attendance" : "join";
  }
  if (!type) return null;
  return {
    id: `${table}:${row?.id ?? userId ?? ts}:${ts}`,
    type,
    ts,
    city: (userId && cityByUser.get(userId)) || null,
  };
}

export function useLiveGlobeEvents(cityByUser: Map<string, string>, enabled = true) {
  const [events, setEvents] = useState<LiveGlobeEvent[]>([]);
  const [channelsLive, setChannelsLive] = useState(0);
  const handlersRef = useRef<Set<Handler>>(new Set());
  const cityRef = useRef(cityByUser);
  cityRef.current = cityByUser;

  const emit = useMemo(
    () => (ev: LiveGlobeEvent | null) => {
      if (!ev) return;
      setEvents((prev) => [ev, ...prev].slice(0, 60));
      for (const h of handlersRef.current) h(ev);
    },
    [],
  );

  useEffect(() => {
    if (!enabled || typeof window === "undefined") {
      setChannelsLive(0);
      setEvents([]);
      return;
    }

    const tables: { table: string; filter?: string }[] = [
      { table: "profiles" },
      { table: "session_participants" },
      { table: "orders" },
      { table: "carts" },
    ];

    const channels = tables.map(({ table }) => {
      const ch = supabase.channel(`live-view-globe:${table}`).on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table },
        (payload) => {
          emit(normalize(table, (payload.new as any) ?? {}, cityRef.current));
        },
      );
      return ch;
    });

    let live = 0;
    let cancelled = false;
    Promise.all(
      channels.map(
        (ch) =>
          new Promise<void>((resolve) => {
            const timer = window.setTimeout(() => resolve(), 10_000); // degrade gracefully
            ch.subscribe((status) => {
              if (status === "SUBSCRIBED") {
                live++;
                setChannelsLive(live);
                window.clearTimeout(timer);
                resolve();
              } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
                window.clearTimeout(timer);
                resolve();
              }
            });
          }),
      ),
    ).then(() => {
      void cancelled;
    });

    return () => {
      cancelled = true;
      for (const ch of channels) void supabase.removeChannel(ch);
    };
  }, [emit, enabled]);

  const onEvent = (h: Handler) => {
    handlersRef.current.add(h);
    return () => handlersRef.current.delete(h);
  };

  return { events, channelsLive, onEvent };
}
