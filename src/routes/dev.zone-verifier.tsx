import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  resolveJakimZoneDetailed,
  isLikelySingapore,
  isLikelyMalaysia,
} from "@/lib/prayer-reference";
import { useStaffLens } from "@/hooks/use-staff-lens";

export const Route = createFileRoute("/dev/zone-verifier")({
  head: () => ({
    meta: [
      { title: "Zone Verifier — ILWIR (dev)" },
      { name: "description", content: "Developer-only coordinate → JAKIM zone verifier." },
      { name: "robots", content: "noindex,nofollow" },
    ],
  }),
  component: ZoneVerifierGate,
});

function ZoneVerifierGate() {
  const { isStaff, isAdmin, loading } = useStaffLens() as any;
  if (loading) {
    return <div className="min-h-screen bg-onyx p-6 text-mist text-sm">Checking access…</div>;
  }
  if (!isAdmin && !isStaff) {
    return (
      <div className="min-h-screen bg-onyx p-6 text-pearl">
        <h1 className="font-display text-xl font-bold">Restricted</h1>
        <p className="mt-2 text-sm text-mist">
          This developer tool is available to ILWIR staff only.
        </p>
      </div>
    );
  }
  return <ZoneVerifier />;
}

const PRESETS: Array<[string, number, number]> = [
  ["KL (WLY01)", 3.139, 101.6869],
  ["Shah Alam (SGR01)", 3.07, 101.52],
  ["Ipoh (PRK02)", 4.5975, 101.0901],
  ["Kuantan (PHG02)", 3.8, 103.33],
  ["Johor Bahru (JHR02)", 1.4927, 103.7414],
  ["Kuching (SWK08)", 1.55, 110.35],
  ["Kota Kinabalu (SBH07)", 5.98, 116.07],
  ["Singapore", 1.3521, 103.8198],
  ["London (outside MY)", 51.5074, -0.1278],
];

function ZoneVerifier() {
  const [lat, setLat] = useState("3.139");
  const [lng, setLng] = useState("101.6869");
  const [verifyTick, setVerifyTick] = useState(0);
  const [verifiedAt, setVerifiedAt] = useState<string | null>(null);

  const parsed = useMemo(() => {
    const la = Number(lat);
    const ln = Number(lng);
    if (!Number.isFinite(la) || !Number.isFinite(ln)) return null;
    if (la < -90 || la > 90 || ln < -180 || ln > 180) return null;
    return { la, ln };
  }, [lat, lng]);

  const result = useMemo(() => {
    if (!parsed) return null;
    return resolveJakimZoneDetailed(parsed.la, parsed.ln);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsed, verifyTick]);

  const onVerify = () => {
    setVerifyTick((n) => n + 1);
    setVerifiedAt(new Date().toLocaleTimeString());
  };

  return (
    <div className="min-h-screen bg-onyx px-5 py-8 text-pearl">
      <div className="mx-auto max-w-xl">
        <h1 className="font-display text-2xl font-bold">Zone verifier</h1>
        <p className="mt-1 text-xs text-mist">
          Developer-only. Enter a coordinate to see the nearest JAKIM zone, centroid distance, and
          Malaysia/Singapore geofence result.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <label className="text-xs">
            <span className="mb-1 block uppercase tracking-[0.2em] text-mist">Latitude</span>
            <input
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              inputMode="decimal"
              className="w-full rounded-lg border border-mist/30 bg-transparent px-3 py-2 font-mono text-sm text-pearl outline-none focus:border-gold"
            />
          </label>
          <label className="text-xs">
            <span className="mb-1 block uppercase tracking-[0.2em] text-mist">Longitude</span>
            <input
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              inputMode="decimal"
              className="w-full rounded-lg border border-mist/30 bg-transparent px-3 py-2 font-mono text-sm text-pearl outline-none focus:border-gold"
            />
          </label>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            type="button"
            onClick={onVerify}
            disabled={!parsed}
            className="rounded-full border border-gold/60 bg-gold/10 px-4 py-1.5 text-[11px] uppercase tracking-[0.2em] text-gold hover:bg-gold/20 disabled:opacity-40"
          >
            Verify vs JAKIM
          </button>
          {verifiedAt && (
            <span className="text-[10px] uppercase tracking-[0.2em] text-mist">
              Verified {verifiedAt}
            </span>
          )}
        </div>

        <div className="mt-6 rounded-2xl border border-gold/30 bg-card p-4 font-mono text-xs">
          {!parsed && <div className="text-red-400">Invalid coordinate.</div>}
          {parsed && result && (
            <>
              <Row k="Coordinate" v={`${parsed.la.toFixed(4)}, ${parsed.ln.toFixed(4)}`} />
              <Row k="In Malaysia" v={String(isLikelyMalaysia(parsed.la, parsed.ln))} />
              <Row k="In Singapore" v={String(isLikelySingapore(parsed.la, parsed.ln))} />
              <Row k="JAKIM zone" v={result.zone?.code ?? "— (outside MY / SG excluded)"} />
              <Row k="Zone name" v={result.zone?.name ?? "—"} />
              <Row
                k="Centroid distance"
                v={result.distanceKm != null ? `${result.distanceKm.toFixed(2)} km` : "—"}
              />
            </>
          )}
        </div>

        <div className="mt-6">
          <p className="mb-2 text-[10px] uppercase tracking-[0.2em] text-mist">Presets</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map(([name, la, ln]) => (
              <button
                key={name}
                type="button"
                onClick={() => {
                  setLat(String(la));
                  setLng(String(ln));
                }}
                className="rounded-full border border-mist/30 px-3 py-1 text-[11px] text-pearl hover:border-gold hover:text-gold"
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1">
      <span className="text-mist">{k}</span>
      <span className="text-pearl">{v}</span>
    </div>
  );
}
