import { create } from "zustand";

type GeoState = {
  lat: number | null;
  lng: number | null;
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
  request: () => void;
  set: (lat: number, lng: number) => void;
};

export const useGeoStore = create<GeoState>((set) => ({
  lat: null,
  lng: null,
  status: "idle",
  set: (lat, lng) => set({ lat, lng, status: "granted" }),
  request: () => {
    if (typeof window === "undefined" || !navigator.geolocation) {
      set({ status: "unavailable" });
      return;
    }
    set({ status: "loading" });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        set({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          status: "granted",
        }),
      () => set({ status: "denied" }),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60_000 },
    );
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
