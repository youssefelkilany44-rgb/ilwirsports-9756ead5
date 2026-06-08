/**
 * PlaySponsorSection — /play-specific sponsor wall.
 *
 * Reads sponsors filtered by `show_on_play_page` and ordered by
 * `play_page_order`, plus the `play_page_config` JSON map. Renders an
 * Adsterra native banner slot at `ad_position` when `ad_enabled` is true.
 *
 * Hardened: any malformed config falls back to safe defaults; missing
 * data hides the section silently without breaking /play.
 */
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { SmartImage } from "@/components/SmartImage";
import {
  listPlayPageSponsors,
  getPlayPageConfig,
  type PlayPageSponsor,
} from "@/lib/play-page.functions";

type ParsedConfig = {
  adEnabled: boolean;
  adScriptId: string | null;
  adPosition: number; // 1-based slot index, clamped 1..max+1
};

function parseConfig(raw: Record<string, any> | undefined): ParsedConfig {
  const r = raw ?? {};
  const enabled = r.ad_enabled === true || r.ad_enabled === "true";
  const scriptIdRaw = r.ad_script_id;
  const scriptId =
    typeof scriptIdRaw === "string" && scriptIdRaw.trim().length > 0
      ? scriptIdRaw.trim()
      : null;
  const posRaw = Number(r.ad_position);
  const position = Number.isFinite(posRaw) && posRaw >= 1 ? Math.floor(posRaw) : 1;
  return { adEnabled: enabled && !!scriptId, adScriptId: scriptId, adPosition: position };
}

function AdsterraSlot({ scriptId }: { scriptId: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !scriptId) return;
    // Avoid double-injection on re-render.
    if (el.dataset.injected === "1") return;
    try {
      const s = document.createElement("script");
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      s.src = `//pl${scriptId}.profitableratecpm.com/${scriptId}/invoke.js`;
      el.appendChild(s);
      el.dataset.injected = "1";
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("[adsterra] inject failed", err);
    }
  }, [scriptId]);
  return (
    <div
      data-testid="play-adsterra-slot"
      ref={ref}
      style={{
        minHeight: 90,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(255,255,255,0.03)",
        border: "1px solid rgba(255,255,255,0.06)",
        borderRadius: 16,
        padding: 12,
      }}
    >
      <div id={`container-${scriptId}`} />
    </div>
  );
}

function SponsorTile({ s }: { s: PlayPageSponsor }) {
  const inner = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(255,255,255,0.04)",
        border: "1px solid rgba(255,255,255,0.08)",
        borderRadius: 16,
        padding: 16,
        minHeight: 90,
      }}
    >
      {s.logo_url ? (
        <SmartImage
          src={s.logo_url}
          alt={s.name}
          style={{ maxHeight: 56, maxWidth: "100%", objectFit: "contain" }}
        />
      ) : (
        <span
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "0.8rem",
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "var(--foreground)",
          }}
        >
          {s.name}
        </span>
      )}
    </div>
  );
  if (s.website) {
    return (
      <a
        href={s.website}
        target="_blank"
        rel="noopener noreferrer"
        style={{ textDecoration: "none" }}
        aria-label={s.name}
      >
        {inner}
      </a>
    );
  }
  return inner;
}

export function PlaySponsorSection() {
  const fetchSponsors = useServerFn(listPlayPageSponsors);
  const fetchConfig = useServerFn(getPlayPageConfig);

  const sponsorsQ = useQuery({
    queryKey: ["play-page-sponsors"],
    queryFn: async () => {
      try {
        return await fetchSponsors();
      } catch {
        return [] as PlayPageSponsor[];
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const configQ = useQuery({
    queryKey: ["play-page-config"],
    queryFn: async () => {
      try {
        return await fetchConfig();
      } catch {
        return {} as Record<string, any>;
      }
    },
    staleTime: 60_000,
    retry: 1,
  });

  const sponsors = Array.isArray(sponsorsQ.data) ? sponsorsQ.data : [];
  const cfg = parseConfig(configQ.data ?? undefined);

  // Nothing to render and no ad → hide section.
  if (sponsors.length === 0 && !cfg.adEnabled) return null;

  // Build items, interleaving the Adsterra slot at position `adPosition`.
  type Item = { kind: "sponsor"; s: PlayPageSponsor } | { kind: "ad" };
  const items: Item[] = sponsors.map((s) => ({ kind: "sponsor", s } as Item));
  if (cfg.adEnabled && cfg.adScriptId) {
    const idx = Math.min(Math.max(cfg.adPosition - 1, 0), items.length);
    items.splice(idx, 0, { kind: "ad" });
  }

  return (
    <section
      data-testid="play-sponsor-section"
      aria-label="ILWIR partners"
      style={{ padding: "28px 24px 16px" }}
    >
      <div
        style={{
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: "0.62rem",
          textTransform: "uppercase",
          letterSpacing: "0.32em",
          color: "color-mix(in oklab, var(--accent) 75%, white 25%)",
          textAlign: "center",
          marginBottom: 14,
        }}
      >
        Powered by
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 12,
        }}
      >
        {items.map((it, i) =>
          it.kind === "ad" ? (
            <AdsterraSlot key={`ad-${i}`} scriptId={cfg.adScriptId!} />
          ) : (
            <SponsorTile key={it.s.id} s={it.s} />
          ),
        )}
      </div>
    </section>
  );
}
