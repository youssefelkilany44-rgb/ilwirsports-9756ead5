/**
 * NearMeControl — client-only "use my location" + radius + sort toggle for
 * public city pages. Persists choices to localStorage so reload preserves
 * the filtered/sorted view without polluting the canonical URL.
 */
import { useEffect, useState } from "react";

export type NearMeState = {
  coords: { lat: number; lng: number } | null;
  radiusKm: 5 | 10 | 25 | 50;
  sort: boolean;
  status: "idle" | "loading" | "granted" | "denied" | "unavailable";
};

const KEY = "ilwir:nearme:v1";
const DEFAULT: NearMeState = { coords: null, radiusKm: 25, sort: true, status: "idle" };

function read(): NearMeState {
  if (typeof window === "undefined") return DEFAULT;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return DEFAULT;
    const j = JSON.parse(raw) as Partial<NearMeState>;
    return { ...DEFAULT, ...j, status: j.coords ? "granted" : "idle" };
  } catch {
    return DEFAULT;
  }
}

function write(s: NearMeState) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      KEY,
      JSON.stringify({ coords: s.coords, radiusKm: s.radiusKm, sort: s.sort }),
    );
  } catch {
    /* quota — ignore */
  }
}

export function useNearMe() {
  const [mounted, setMounted] = useState(false);
  const [state, setState] = useState<NearMeState>(DEFAULT);

  useEffect(() => {
    setMounted(true);
    setState(read());
  }, []);

  useEffect(() => {
    if (mounted) write(state);
  }, [state, mounted]);

  return { state, setState, mounted };
}

interface Props {
  state: NearMeState;
  setState: (s: NearMeState) => void;
  mounted: boolean;
}

export function NearMeControl({ state, setState, mounted }: Props) {
  if (!mounted) return null;

  const request = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setState({ ...state, status: "unavailable" });
      return;
    }
    setState({ ...state, status: "loading" });
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setState({
          ...state,
          coords: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          status: "granted",
        }),
      (err) =>
        setState({
          ...state,
          status: err.code === err.PERMISSION_DENIED ? "denied" : "unavailable",
        }),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 5 * 60_000 },
    );
  };

  return (
    <div className="mt-7 rounded-2xl border border-gold/20 bg-card/40 p-4 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-3">
        {!state.coords ? (
          <button
            type="button"
            onClick={request}
            className="inline-flex items-center gap-2 rounded-full bg-gold px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-background transition hover:bg-gold/90 disabled:opacity-60"
            disabled={state.status === "loading"}
          >
            {state.status === "loading" ? "Locating…" : "Use my location"}
          </button>
        ) : (
          <>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] uppercase tracking-wider text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Near you
            </span>
            <div className="inline-flex overflow-hidden rounded-full border border-gold/20 bg-background/30 text-[11px]">
              {([5, 10, 25, 50] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setState({ ...state, radiusKm: r })}
                  className={
                    "px-3 py-1.5 font-mono uppercase tracking-wider transition " +
                    (state.radiusKm === r
                      ? "bg-gold text-background"
                      : "text-mist hover:text-pearl")
                  }
                >
                  {r} km
                </button>
              ))}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] uppercase tracking-wider text-mist">
              <input
                type="checkbox"
                checked={state.sort}
                onChange={(e) => setState({ ...state, sort: e.target.checked })}
                className="h-3.5 w-3.5 accent-gold"
              />
              Sort by distance
            </label>
            <button
              type="button"
              onClick={() => setState({ ...DEFAULT, status: "idle" })}
              className="ml-auto text-[11px] uppercase tracking-wider text-mist underline-offset-4 hover:underline"
            >
              Clear
            </button>
          </>
        )}
        {state.status === "denied" && (
          <p className="basis-full text-[11px] text-mist">
            Location permission denied. Enable it in your browser to sort by distance.
          </p>
        )}
      </div>
    </div>
  );
}
