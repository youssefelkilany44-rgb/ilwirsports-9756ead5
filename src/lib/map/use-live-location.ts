import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Spec 026 T024 — the player's own position, watched in the browser only.
 *
 * Nothing here is sent to the server: the coordinates live in component state
 * and disappear with the page. The state is explicit so the map can be honest —
 * a denied permission shows "Enable location" instead of a dot at a guess.
 */
export type LiveLocationState = "idle" | "prompt" | "granted" | "denied" | "unavailable";

export type LiveLocationCoords = { lat: number; lng: number };

export type LiveLocation = {
  state: LiveLocationState;
  coords: LiveLocationCoords | null;
  /** Radius of the accuracy circle, in metres. Null until the first real fix. */
  accuracyM: number | null;
  request: () => void;
};

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 5000,
  timeout: 15000,
};

export function useLiveLocation(): LiveLocation {
  const supported = typeof navigator !== "undefined" && !!navigator.geolocation;
  const [state, setState] = useState<LiveLocationState>(supported ? "idle" : "unavailable");
  const [coords, setCoords] = useState<LiveLocationCoords | null>(null);
  const [accuracyM, setAccuracyM] = useState<number | null>(null);
  const watchId = useRef<number | null>(null);

  const stop = useCallback(() => {
    if (watchId.current !== null && typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
  }, []);

  const request = useCallback(() => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState("unavailable");
      return;
    }
    stop();
    setState("prompt");
    watchId.current = navigator.geolocation.watchPosition(
      (position) => {
        const lat = Number(position.coords.latitude);
        const lng = Number(position.coords.longitude);
        // A malformed fix must not move the dot to nowhere; keep the last good one.
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        const accuracy = Number(position.coords.accuracy);
        setCoords({ lat, lng });
        setAccuracyM(Number.isFinite(accuracy) ? accuracy : null);
        setState("granted");
      },
      (error) => {
        const denied = (error as GeolocationPositionError | undefined)?.code === 1;
        if (denied) {
          setCoords(null);
          setAccuracyM(null);
        }
        setState(denied ? "denied" : "unavailable");
      },
      WATCH_OPTIONS,
    );
  }, [stop]);

  useEffect(() => stop, [stop]);

  return { state, coords, accuracyM, request };
}
