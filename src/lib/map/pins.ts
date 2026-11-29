type DivIconOptions = {
  className: string;
  html: string;
  iconSize: [number, number];
  iconAnchor: [number, number];
};

type DivIconFactory<T> = {
  divIcon: (options: DivIconOptions) => T;
};

export type SessionMapPinOptions = {
  title: string;
  sportSlug?: string | null;
  tone?: "open" | "filling" | "last" | "unknown";
  selected?: boolean;
  isJoinedOrHosted?: boolean;
  isHosted?: boolean;
};

const SPORT_GLYPHS: Record<string, string> = {
  football: '<circle cx="12" cy="12" r="8.5"/><path d="m12 7 3 2.2-1.1 3.5h-3.8L9 9.2 12 7Zm-2.9 5.7-3.2 1.1m9.9-1.1 3.2 1.1M9 9.2 7.4 6.7m7.6 2.5 1.6-2.5M10.1 12.7l-1.5 4m6.4-4 1.5 4m-6.4-4 2.1 4.1 2.3-.1"/>',
  basketball: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.9 9.2c5.4 0 10.8 5.6 10.8 11.1M20.1 9.2c-5.4 0-10.8 5.6-10.8 11.1M4.3 7.2c4.8 1 10.6 1 15.4 0"/>',
  tennis: '<circle cx="12" cy="12" r="8.5"/><path d="M6 5.8c3 1.7 4.8 4.2 5.4 7.4.4 2.2.1 4-.8 5.1m7.4-12.1c-3 1.7-4.8 4.2-5.4 7.4-.4 2.2-.1 4 .8 5.1"/>',
  badminton: '<path d="m7.3 4.4 12.3 12.3m-14.2-8 4-4m-1.2 6.8 4-4m-1.2 6.8 4-4m-1.2 6.8 4-4M17 20l3-3"/><path d="m5.4 4.4 2.2 2.2"/>',
  volleyball: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5c2.7 3.1 3.7 6.1 2.9 9.1-.7 2.6-2.6 5.2-5.8 7.8M20.5 12c-4-1.4-7.1-1.2-9.4.5-2 1.5-3.4 4.2-4.1 7.9M7.4 4.5c-.7 4.2.1 7.2 2.4 9.1 2 1.6 5 2.4 9 2.3"/>',
};

const GENERIC_SPORT_GLYPH = '<circle cx="12" cy="12" r="8.5"/><path d="m12 7 3 2.2-1.1 3.5h-3.8L9 9.2 12 7Zm-2.9 5.7-3.2 1.1m9.9-1.1 3.2 1.1M9 9.2 7.4 6.7m7.6 2.5 1.6-2.5M10.1 12.7l-1.5 4m6.4-4 1.5 4"/>';

function sportGlyph(sportSlug?: string | null): string {
  const slug = sportSlug?.toLowerCase().replace(/[_\s]+/g, "-") ?? "";
  const glyphKey =
    /^(football|soccer|futsal)$/.test(slug) ? "football" :
    /^(basketball)$/.test(slug) ? "basketball" :
    /^(tennis|padel|squash|pickleball|table-tennis|table-tennis-ping-pong)$/.test(slug) ? "tennis" :
    /^(badminton)$/.test(slug) ? "badminton" :
    /^(volleyball)$/.test(slug) ? "volleyball" :
    "generic";
  const paths = SPORT_GLYPHS[glyphKey] ?? GENERIC_SPORT_GLYPH;
  return `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&": return "&amp;";
      case "<": return "&lt;";
      case ">": return "&gt;";
      case '"': return "&quot;";
      default: return "&#39;";
    }
  });
}

export function buildSessionPinHtml(pin: SessionMapPinOptions): string {
  const classes = [
    "ilwir-map-pin",
    `ilwir-map-pin--${pin.tone ?? "open"}`,
    pin.selected ? "ilwir-map-pin--selected" : "",
    pin.isJoinedOrHosted ? "ilwir-map-pin--personal" : "",
    pin.isHosted ? "ilwir-map-pin--hosted" : "",
  ].filter(Boolean).join(" ");
  const safeTitle = escapeHtml(pin.title || "Session");
  const hostedCrown = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2 8 5 4 5-7 5 7 5-4-2 11H4L2 8Z"/><path d="M5 21h14"/></svg>';
  return `<span class="${classes}" role="img" aria-label="${pin.isHosted ? "Hosted session: " : ""}${safeTitle}"><span class="ilwir-map-pin__core">${pin.isHosted ? hostedCrown : sportGlyph(pin.sportSlug)}</span>${pin.isHosted ? '<span class="ilwir-map-pin__host-label">HOST</span>' : ""}</span>`;
}

export function createSessionPinIcon<T>(L: DivIconFactory<T>, pin: SessionMapPinOptions): T {
  return L.divIcon({
    className: "ilwir-map-pin-icon",
    iconSize: [44, 44],
    iconAnchor: [22, 22],
    html: buildSessionPinHtml(pin),
  });
}

export function createSessionClusterIcon<T>(L: DivIconFactory<T>, childCount: number): T {
  const count = Number.isFinite(childCount) ? Math.max(0, Math.trunc(childCount)) : 0;
  const label = `${count} nearby ${count === 1 ? "session" : "sessions"}`;
  return L.divIcon({
    className: "ilwir-map-cluster-icon",
    iconSize: [48, 48],
    iconAnchor: [24, 24],
    html: `<span class="ilwir-map-cluster" role="img" aria-label="${label}"><span class="ilwir-map-cluster__count">${count}</span></span>`,
  });
}
