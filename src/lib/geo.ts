import { create } from "zustand";

type GeoState = {
  lat: number | null;
  lng: number | null;
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
  area: string | null;
  areaStatus: "idle" | "loading" | "ready" | "error";
  request: () => void;
  set: (lat: number, lng: number) => void;
  loadArea: () => Promise<void>;
};

export const useGeoStore = create<GeoState>((set, get) => ({
  lat: null,
  lng: null,
  status: "idle",
  area: null,
  areaStatus: "idle",
  set: (lat, lng) => {
    set({ lat, lng, status: "granted" });
    get().loadArea();
  },
  request: () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      set({ status: "unavailable" });
      return;
    }
    set({ status: "loading" });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        set({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          status: "granted",
        });
        get().loadArea();
      },
      () => set({ status: "denied" }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
  },
  loadArea: async () => {
    const { lat, lng, areaStatus } = get();
    if (lat == null || lng == null) return;
    if (areaStatus === "loading") return;
    set({ areaStatus: "loading" });
    try {
      // OSM Nominatim free endpoint. Coarse zoom keeps us at city/area level
      // and avoids leaking street-level addresses to the UI.
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=12&lat=${lat}&lon=${lng}`,
        { headers: { Accept: "application/json" } },
      );
      if (!res.ok) throw new Error(`reverse-geocode ${res.status}`);
      const json = (await res.json()) as { address?: Record<string, string> };
      const a = json.address ?? {};
      const area =
        a.suburb ||
        a.neighbourhood ||
        a.city ||
        a.town ||
        a.village ||
        a.county ||
        a.state ||
        null;
      set({ area, areaStatus: area ? "ready" : "error" });
    } catch {
      set({ areaStatus: "error" });
    }
  },
}));

export function haversine(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
