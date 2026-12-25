/**
 * Canonical ILWIR share poster renderer (1080×1350).
 *
 * Single source of truth for both:
 *   - Player/Host Share Preview (ShareSheet)
 *   - Invite Vault WhatsApp Preview (InviteSharePreviewModal via invite-image.ts)
 *
 * Pure 2D canvas, no React. Produces a 4:5 PNG blob ready for WhatsApp/IG share.
 */

import QRCode from "qrcode";

/* ── ILWIR brand bits ──────────────────────────────────────────────── */
const PILLARS = [
  "Iman • Leadership • Workrate • Ikhlas • Respect",
  "Workrate over hype",
  "Brotherhood through sport",
  "Play with ikhlas",
  "Lead with discipline",
  "Respect everyone",
];
/* Five ILWIR pillars rendered as premium mini-chips on the poster.
 * Glyphs chosen to read as luxury sport iconography, not religious clichés. */
const FIVE_PILLARS: { label: string; glyph: string }[] = [
  { label: "IMAN", glyph: "☾" }, // crescent
  { label: "LEADERSHIP", glyph: "✦" }, // honor star
  { label: "WORKRATE", glyph: "⚡" }, // lightning
  { label: "IKHLAS", glyph: "◇" }, // diamond
  { label: "RESPECT", glyph: "⛨" }, // shield
];
const TAGLINES = [
  "Built through workrate.",
  "Brotherhood starts here.",
  "Elite mindset. Pure intentions.",
  "No ego. Just ILWIR.",
  "Play for barakah.",
];
const SPONSORS = ["ILWIR Sports", "Little Egypt Shop"];
function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
/**
 * Deterministic picker: same (seed, array) always returns the same element.
 * Used so the share poster renders byte-stable per session+mood and visual
 * diff CI can hash output across builds without flakes.
 */
function pickDet<T>(arr: T[], seed: number): T {
  if (arr.length === 0) throw new Error("pickDet: empty array");
  return arr[Math.abs(seed) % arr.length];
}
/* Cheap stable string hash → 32-bit unsigned int. */
function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* Sport-aware atmosphere: palette + tagline pool + mood key.
 *   football  → STADIUM   (deep emerald field glow + spotlight pillars)
 *   basketball→ ARENA     (warm orange floodlights + halo)
 *   badminton → SPEED     (emerald speed-trail streaks)
 *   futsal    → INDOOR    (cool teal indoor cinematic)
 */
export type Mood = "stadium" | "arena" | "speed" | "indoor";
export type Palette = { accent: string; glow: string; label: string; mood: Mood };
export function sportPalette(sport: string | null | undefined): Palette {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket"))
    return { accent: "#FF8A3D", glow: "#FFB070", label: "ARENA", mood: "arena" };
  if (s.includes("badmin"))
    return { accent: "#3DF5B4", glow: "#7CFFD2", label: "SPEED", mood: "speed" };
  if (s.includes("futsal"))
    return { accent: "#6CE7C8", glow: "#A7F3D9", label: "INDOOR", mood: "indoor" };
  return { accent: "#34D399", glow: "#86EFAC", label: "STADIUM", mood: "stadium" };
}
const SPORT_TAGLINES: Record<Mood, string[]> = {
  stadium: ["Stadium nights. Pure ILWIR.", "Built through workrate.", "No ego. Just ILWIR."],
  arena: ["Bright lights. Quiet hearts.", "Run the floor with ikhlas.", "Elite mindset."],
  speed: ["Every shuttle. Full intent.", "Sharp feet. Soft heart.", "Play with barakah."],
  indoor: [
    "Indoor cinema. Outdoor brotherhood.",
    "Tight courts. Tight bonds.",
    "Lead with discipline.",
  ],
};
export type SessionLite = {
  id: string;
  title: string;
  description?: string | null;
  venue_address?: string | null;
  venue_name?: string | null;
  start_at: string;
  end_at?: string | null;
  capacity?: number | null;
  sports?: { name?: string | null } | null;
  host?: { display_name?: string | null; username?: string | null } | null;
  skill_level?: string | null;
  min_skill?: string | null;
  tags?: string[] | null;
  photographer?: boolean | null;
};

export function fmtWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "long" });
  const date = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  return { day, date, time, full: `${day} • ${time}` };
}

export function sportEmoji(sport: string | null | undefined) {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket")) return "🏀";
  if (s.includes("badmin")) return "🏸";
  if (s.includes("futsal")) return "⚽";
  if (s.includes("foot")) return "⚽";
  if (s.includes("tennis")) return "🎾";
  if (s.includes("volley")) return "🏐";
  return "🏟️";
}
/* Session lifecycle for state-aware copy. */
export type SessionState = "upcoming" | "live" | "completed";
export function deriveState(session: SessionLite): SessionState {
  const now = Date.now();
  const start = new Date(session.start_at).getTime();
  const end = session.end_at ? new Date(session.end_at).getTime() : start + 90 * 60 * 1000;
  if (now < start) return "upcoming";
  if (now <= end) return "live";
  return "completed";
}

/* Deep-link validator: always returns an absolute, premium session URL on
 * the canonical production origin. NEVER uses `window.location.origin`,
 * so sandbox / preview hosts (lovableproject.com) can never leak into a
 * shareable link. Prefers the vanity slug; falls back to `/sessions/<id>`
 * on the canonical domain when no slug has been claimed yet. */
import { buildSessionShareUrl } from "@/lib/routes";
export function buildSessionUrl(
  sessionOrId: string | { id: string; slug?: string | null },
): string {
  if (typeof sessionOrId === "string") {
    const id = sessionOrId.trim();
    if (!id) throw new Error("Missing session id");
    return buildSessionShareUrl({ id });
  }
  const id = (sessionOrId.id ?? "").trim();
  if (!id) throw new Error("Missing session id");
  return buildSessionShareUrl({ id, slug: sessionOrId.slug ?? null });
}

export function ctaForState(state: SessionState): string {
  if (state === "live") return "Live now — drop in:";
  if (state === "completed") return "Session ended — catch the next one:";
  return "Join the session:";
}
export function validateForPoster(session: SessionLite, joinedCount: number | null) {
  const sport = (session.sports?.name ?? "Session").trim() || "Session";
  const title = (session.title ?? "").trim() || "ILWIR Session";
  const venueName = session.venue_name?.trim() || null;
  const venueAddr = session.venue_address?.trim() || null;
  const venueLine = venueName ?? venueAddr ?? "Venue TBA";
  const capacity = Math.max(0, session.capacity ?? 0);
  const joined = joinedCount === null ? null : Math.max(0, joinedCount);
  const slotsLeft = capacity > 0 && joined !== null ? Math.max(0, capacity - joined) : null;
  const hostDisplay = session.host?.display_name?.trim() || "";
  const hostUsername = session.host?.username?.trim() || "";
  const hostName =
    hostDisplay && hostUsername
      ? `${hostDisplay} @${hostUsername}`
      : hostDisplay || (hostUsername ? `@${hostUsername}` : "ILWIR Host");
  const skill = (session.skill_level ?? session.min_skill)?.toString().trim() || null;
  const tags = (session.tags ?? [])
    .filter((t): t is string => !!t && typeof t === "string")
    .map((t) => t.trim())
    .filter(Boolean);
  return {
    title,
    sport,
    venueName,
    venueAddr,
    venueLine,
    capacity,
    joined,
    slotsLeft,
    hostName,
    skill,
    tags,
    photographer: !!session.photographer,
  };
}
export async function renderSharePoster(
  session: SessionLite,
  url: string,
  joinedCount: number | null,
): Promise<Blob> {
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d")!;
  const palette = sportPalette(session.sports?.name);
  const when = fmtWhen(session.start_at);
  const emoji = sportEmoji(session.sports?.name);
  const v = validateForPoster(session, joinedCount);
  const {
    title,
    sport,
    venueName,
    venueAddr,
    venueLine,
    capacity,
    joined,
    slotsLeft,
    hostName,
    skill,
    tags,
    photographer,
  } = v;
  /* Deterministic seed from session + mood so identical inputs render byte-
   * stable across environments. CI diff hashes rely on this. */
  const seed = hashString(`${session.id ?? ""}|${palette.mood}|${title}`);
  const tagline = pickDet(SPORT_TAGLINES[palette.mood], seed);
  const pillars = pickDet(PILLARS, seed ^ 0x9e3779b9);

  /* ── Background: matte carbon black ───────────────────────────────── */
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#050505");
  bg.addColorStop(0.55, "#0a0d0c");
  bg.addColorStop(1, "#000000");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Carbon weave texture — fine cross-hatch reads as brushed dark metal
  drawCarbonWeave(g, W, H);

  // Gold sheen bands at top + bottom edges (brushed gold prestige)
  drawGoldSheen(g, W, H);

  /* ── Mood-specific atmosphere ───────────────────────────────────── */
  if (palette.mood === "stadium") {
    drawCone(g, 180, -120, 520, 1100, hexA(palette.glow, 0.18));
    drawCone(g, W - 180, -120, 520, 1100, hexA(palette.glow, 0.18));
    const field = g.createRadialGradient(W / 2, H - 80, 60, W / 2, H - 80, 700);
    field.addColorStop(0, hexA(palette.accent, 0.22));
    field.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = field;
    g.fillRect(0, 0, W, H);
  } else if (palette.mood === "arena") {
    const halo = g.createRadialGradient(W / 2, 0, 60, W / 2, 200, 720);
    halo.addColorStop(0, hexA(palette.glow, 0.4));
    halo.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, W, H);
    drawCone(g, 0, 200, 380, 900, hexA(palette.accent, 0.12));
    drawCone(g, W, 200, 380, 900, hexA(palette.accent, 0.12));
  } else if (palette.mood === "speed") {
    g.save();
    for (let i = 0; i < 14; i++) {
      const y = 80 + i * 92;
      const alpha = 0.06 + (i % 3) * 0.05;
      g.strokeStyle = hexA(palette.glow, alpha);
      g.lineWidth = 2 + (i % 2) * 2;
      g.beginPath();
      g.moveTo(-100, y);
      g.lineTo(W + 100, y - 220);
      g.stroke();
    }
    g.restore();
  } else {
    const vg = g.createRadialGradient(W / 2, H / 2, 200, W / 2, H / 2, 900);
    vg.addColorStop(0, hexA(palette.glow, 0.16));
    vg.addColorStop(1, "rgba(0,0,0,0.6)");
    g.fillStyle = vg;
    g.fillRect(0, 0, W, H);
  }

  // Subtle Islamic 8-point geometric pattern — futuristic, not ornamental
  drawIslamicPattern(g, W, H, palette.glow);

  // Floating light particles (stadium dust, premium ambience)
  drawParticles(g, W, H, palette.glow);

  // Faint tactical grid (preserved — adds depth/rhythm)
  g.save();
  g.globalAlpha = 0.045;
  g.strokeStyle = palette.glow;
  g.lineWidth = 1;
  for (let i = -H; i < W; i += 48) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H, H);
    g.stroke();
  }
  g.restore();

  // Cinematic vignette (darkens corners, focuses center)
  const vign = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.75);
  vign.addColorStop(0, "rgba(0,0,0,0)");
  vign.addColorStop(1, "rgba(0,0,0,0.7)");
  g.fillStyle = vign;
  g.fillRect(0, 0, W, H);

  /* ── Glass card frame with gold corner brackets ─────────────────── */
  const pad = 56;
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  roundRect(g, cardX, cardY, cardW, cardH, 48);
  g.save();
  const cardBg = g.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  cardBg.addColorStop(0, "rgba(255,255,255,0.05)");
  cardBg.addColorStop(1, "rgba(255,255,255,0.015)");
  g.fillStyle = cardBg;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = hexA(palette.accent, 0.5);
  g.shadowColor = hexA(palette.accent, 0.65);
  g.shadowBlur = 32;
  g.stroke();
  g.restore();

  // Brushed gold corner brackets — luxury frame accent
  drawGoldCorners(g, cardX, cardY, cardW, cardH, 48);

  /* ── ILWIR wordmark (left) + mood eyebrow ────────────────────────── */
  g.textAlign = "left";
  g.fillStyle = "#FFFFFF";
  g.font = "900 30px 'Space Grotesk', system-ui, sans-serif";
  g.fillText("ILWIR", cardX + 44, cardY + 78);
  g.fillStyle = hexA(palette.accent, 0.95);
  g.font = "700 18px 'Space Grotesk', system-ui, sans-serif";
  g.fillText(`• ${palette.label} INVITE`, cardX + 44 + 110, cardY + 78);

  // Gold dot accent right
  g.beginPath();
  g.arc(cardX + cardW - 56, cardY + 70, 7, 0, Math.PI * 2);
  g.fillStyle = "#D4AF37";
  g.shadowColor = "#D4AF37";
  g.shadowBlur = 18;
  g.fill();
  g.shadowBlur = 0;

  /* ── Sport emoji ─────────────────────────────────────────────────── */
  g.font = "110px serif";
  g.fillText(emoji, cardX + 44, cardY + 220);

  /* ── Title — auto-shrink to fit, wrap up to 2 lines ───────────────── */
  g.fillStyle = "#FFFFFF";
  const titleMaxW = cardW - 88;
  let titleFont = 70;
  // Shrink font (70→44px) until first word fits, then wrap to 2 lines.
  while (titleFont > 44) {
    g.font = `800 ${titleFont}px 'Space Grotesk', system-ui, sans-serif`;
    const longest = title.split(" ").reduce((m, w) => Math.max(m, g.measureText(w).width), 0);
    if (longest <= titleMaxW) break;
    titleFont -= 4;
  }
  g.font = `800 ${titleFont}px 'Space Grotesk', system-ui, sans-serif`;
  wrapText(g, title, cardX + 44, cardY + 320, titleMaxW, titleFont + 10, 2);

  /* ── Sport + tag chips (multi-row, with overflow indicator) ──────── */
  g.fillStyle = hexA(palette.glow, 0.95);
  g.font = "700 26px 'Space Grotesk', sans-serif";
  g.fillText(sport.toUpperCase(), cardX + 44, cardY + 500);

  if (tags.length) {
    const startX = cardX + 44;
    const maxX = cardX + cardW - 44;
    let cx = startX;
    let cy = cardY + 530;
    const chipH = 32;
    const rowGap = 8;
    const maxRows = 2;
    let row = 0;
    g.font = "600 18px 'Space Grotesk', sans-serif";
    for (let i = 0; i < tags.length; i++) {
      const label = `#${tags[i]}`;
      const tw = Math.min(g.measureText(label).width + 24, maxX - startX);
      // Wrap to next row if it would overflow
      if (cx + tw > maxX) {
        row++;
        if (row >= maxRows) {
          // Render overflow badge "+N" on the last visible row
          const remaining = tags.length - i;
          if (remaining > 0) {
            const badge = `+${remaining}`;
            const bw = g.measureText(badge).width + 20;
            if (cx + bw <= maxX) {
              roundRect(g, cx, cy, bw, chipH, 16);
              g.fillStyle = hexA(palette.glow, 0.18);
              g.fill();
              g.fillStyle = hexA(palette.glow, 0.95);
              g.fillText(badge, cx + 10, cy + 22);
            }
          }
          break;
        }
        cx = startX;
        cy += chipH + rowGap;
      }
      roundRect(g, cx, cy, tw, chipH, 16);
      g.fillStyle = hexA(palette.accent, 0.14);
      g.fill();
      g.strokeStyle = hexA(palette.accent, 0.4);
      g.lineWidth = 1;
      g.stroke();
      g.fillStyle = hexA(palette.glow, 0.9);
      g.fillText(label, cx + 12, cy + 22);
      cx += tw + 8;
    }
  }

  /* ── BREAKPOINT-DRIVEN BOTTOM LAYOUT ─────────────────────────────────
   * Three modes selected by available vertical headroom between the info
   * block and the bottom-anchored zones:
   *
   *   wide    — host (left) + QR (right) row · CTA · pillars · sponsors
   *   compact — same hierarchy, gaps/rowH/QR shrunk to fit
   *   stack   — QR drops below CTA (centered, smaller); host collapses to
   *             a single eyebrow+name line above the CTA
   *
   * Stage 1 picks rowH/qrSize/gaps. Stage 2 anchors zones bottom-up.
   * No absolute positioning of major blocks — every y is derived from
   * sponsorBaseline upward so the chain reflows together. */
  const sponsorBaseline = cardY + cardH - 22;
  const pillarH = 52;
  const ctaH = 70;
  const ctaW = cardW - 88;
  const ctaCX = cardX + 44;
  const qrPad = 26;
  const iconCol = 60;
  const venueMaxW = cardW - 88 - iconCol;
  const showAddr = !!(venueName && venueAddr && venueAddr !== venueName);
  const infoStart = cardY + 600;

  // ── STAGE 1: measure what info needs, choose mode ───────────────────
  // Bottom zone height needed by each mode (above the sponsorBaseline+pillar):
  //   wide/compact bottom block = QR/host row + gap + CTA
  //   stack bottom block        = single-line host + CTA + QR mini + gap
  function infoNeeded(rowH: number) {
    return rowH /*date*/ + rowH /*venue*/ + (showAddr ? 18 : 0) + rowH /*combined*/;
  }
  // Headroom available between infoStart and the pillar strip top, minus a
  // 28px breathing band that the bottom block always consumes.
  const pillarTopWide = sponsorBaseline - 20 - pillarH;
  // Wide mode bottom block: QR panel (290) + 28 gap + CTA (70) = 388 above pillarY
  const wideBottomBlock = 290 + 28 + 70 + 20; // +20 inter-row gap to info
  const compactBottomBlock = 232 + 16 + 70 + 14; // smaller QR panel (180 qr + pad+label)
  const stackBottomBlock = 56 + 14 + 70 + 14 + 180 + 16; // host line + CTA + mini QR

  const available = pillarTopWide - infoStart;
  let mode: "wide" | "compact" | "stack";
  let rowH: number;
  let qrSize: number;
  let labelBand: number;
  let topGap: number; // gap between info block and bottom block
  if (available - infoNeeded(52) >= wideBottomBlock) {
    mode = "wide";
    rowH = 52;
    qrSize = 200;
    labelBand = 38;
    topGap = 28;
  } else if (available - infoNeeded(44) >= compactBottomBlock) {
    mode = "compact";
    rowH = 44;
    qrSize = 180;
    labelBand = 32;
    topGap = 18;
  } else {
    mode = "stack";
    rowH = 42;
    qrSize = 160;
    labelBand = 28;
    topGap = 14;
  }

  // ── STAGE 2: anchor zones bottom-up based on mode ───────────────────
  const pillarY = pillarTopWide;
  const panelW = qrSize + qrPad * 2;
  const panelH = qrSize + qrPad * 2 + labelBand;
  let ctaY: number;
  let panelX: number;
  let panelY: number;
  let hostRowTop: number; // top of host strip (wide/compact) or single-line (stack)
  let bottomTop: number; // hard ceiling for the info zone
  if (mode === "stack") {
    // host single-line → CTA → QR mini (centered) → pillars
    panelX = cardX + (cardW - panelW) / 2;
    panelY = pillarY - topGap - panelH;
    ctaY = panelY - topGap - ctaH;
    hostRowTop = ctaY - 14 - 56; // 56px single-line host band
    bottomTop = hostRowTop - 20;
  } else {
    ctaY = pillarY - (mode === "wide" ? 20 : 14) - ctaH;
    panelX = cardX + cardW - 44 - panelW;
    panelY = ctaY - topGap - panelH;
    hostRowTop = panelY;
    bottomTop = panelY;
  }
  const qrX = panelX + qrPad;
  const qrY = panelY + qrPad;
  const contentMaxY = bottomTop - 20;

  /* ── Info rows — every row guarded against overflow ───────────────── */
  let rowY = infoStart;
  drawInfoRow(g, "📅", `${when.day} • ${when.date} · ${when.time}`, cardX + 44, rowY, palette);
  rowY += rowH;
  drawInfoRow(
    g,
    "📍",
    fitText(g, venueLine, venueMaxW, 32, "500 32px 'Space Grotesk', sans-serif"),
    cardX + 44,
    rowY,
    palette,
  );
  if (showAddr && rowY + 24 < contentMaxY) {
    g.fillStyle = "rgba(255,255,255,0.55)";
    g.font = "500 18px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(g, venueAddr!, venueMaxW, 18, "500 18px 'Space Grotesk', sans-serif"),
      cardX + 44 + iconCol,
      rowY + 24,
    );
    rowY += 18;
  }
  rowY += rowH;
  const capText =
    joinedCount === null ? "View session for availability" : capacity > 0 ? `${slotsLeft} slots left • ${joinedCount}/${capacity}` : "Open session";
  const skillText = skill ? `${capitalize(skill)} skill` : "All levels";
  const combined = `${capText}  ·  ${skillText}`;
  // Final row only renders if it fits; otherwise we drop it silently to
  // respect the QR/CTA safe zone (no overlap, ever).
  if (rowY + rowH <= contentMaxY) {
    drawInfoRow(
      g,
      "👥",
      fitText(g, combined, cardW - 88 - iconCol, 30, "500 30px 'Space Grotesk', sans-serif"),
      cardX + 44,
      rowY,
      palette,
    );
    rowY += rowH;
  }
  if (rowY > contentMaxY) {
    console.warn("[ShareSheet] info zone exceeded safe ceiling", rowY, contentMaxY, mode);
  }

  /* ── Bottom composition — strict zones, QR isolated in its own card ──
   *   ┌─ HOSTED BY (left, reflows under hostMaxW) ┐  ┌── QR PANEL ──┐
   *   │  host name / branded link                 │  │ quiet zone   │
   *   │                                           │  │ + QR + label │
   *   ├─ JOIN THE SESSION (full-width pill) ──────┤  └──────────────┘
   *   ├─ pillars (5 chips, evenly spaced) ────────────────────────────
   *   └─ POWERED BY · sponsors (centered, tiny) ──────────────────── ─
   */

  // Subtle hairline separator above bottom block
  g.fillStyle = hexA(palette.accent, 0.18);
  g.fillRect(cardX + 44, bottomTop - 24, cardW - 88, 1);

  // ── QR SAFE ZONE: dark backplate locking the QR module from the host strip.
  // Drawn BEFORE the panel so nothing else can claim this rectangle of the card.
  g.save();
  roundRect(g, panelX - 18, panelY - 18, panelW + 36, panelH + 36, 32);
  g.fillStyle = "rgba(0,0,0,0.55)";
  g.fill();
  g.restore();

  // ── QR glass-metal card (isolated module, own z-layer) ──────────────
  g.save();
  roundRect(g, panelX - 3, panelY - 3, panelW + 6, panelH + 6, 28);
  const panelEdge = g.createLinearGradient(panelX, panelY, panelX + panelW, panelY + panelH);
  panelEdge.addColorStop(0, "#7A5A1E");
  panelEdge.addColorStop(0.5, "#F5D27A");
  panelEdge.addColorStop(1, "#7A5A1E");
  g.fillStyle = panelEdge;
  g.shadowColor = hexA(palette.accent, 0.65);
  g.shadowBlur = 42;
  g.fill();
  g.shadowBlur = 0;
  g.restore();
  roundRect(g, panelX, panelY, panelW, panelH, 26);
  const panelBg = g.createLinearGradient(panelX, panelY, panelX, panelY + panelH);
  panelBg.addColorStop(0, "rgba(255,255,255,0.97)");
  panelBg.addColorStop(1, "rgba(238,232,220,0.94)");
  g.fillStyle = panelBg;
  g.fill();
  // Quiet zone — pure white inset behind QR for reliable scanning
  roundRect(g, qrX - 8, qrY - 8, qrSize + 16, qrSize + 16, 14);
  g.fillStyle = "#FFFFFF";
  g.fill();
  await drawQR(g, url, qrX, qrY, qrSize);
  g.fillStyle = "#0a0a0a";
  g.font = "800 18px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("SCAN TO JOIN", panelX + panelW / 2, panelY + panelH - 14);
  g.textAlign = "left";

  // ── Host block ─────────────────────────────────────────────────────
  // In wide/compact: left column beside QR, reflows under hostMaxW.
  // In stack: single-line eyebrow + name + link, full card width.
  if (mode === "stack") {
    const hostColX = cardX + 44;
    const hostMaxW = cardW - 88;
    g.fillStyle = hexA(palette.accent, 0.85);
    g.font = "700 14px 'Space Grotesk', sans-serif";
    g.fillText("ILWIR SPORTS HOST BY", hostColX, hostRowTop + 18);
    g.fillStyle = "#FFFFFF";
    g.font = "800 26px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(g, hostName, hostMaxW, 26, "800 26px 'Space Grotesk', sans-serif"),
      hostColX,
      hostRowTop + 48,
    );
  } else {
    const hostColX = cardX + 44;
    const hostGutter = 44; // extra breathing room from QR safe-zone scrim
    const hostMaxW = Math.max(160, panelX - 18 - hostGutter - hostColX);
    g.fillStyle = hexA(palette.accent, 0.85);
    g.font = "700 16px 'Space Grotesk', sans-serif";
    g.fillText("ILWIR SPORTS HOST BY", hostColX, hostRowTop + 24);
    g.fillStyle = "#FFFFFF";
    g.font = "800 36px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(g, hostName, hostMaxW, 36, "800 36px 'Space Grotesk', sans-serif"),
      hostColX,
      hostRowTop + 70,
    );
    g.fillStyle = hexA(palette.accent, 0.6);
    g.fillRect(hostColX, hostRowTop + 84, Math.min(120, hostMaxW), 2);
    g.fillStyle = hexA(palette.glow, 0.85);
    g.font = "600 16px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(
        g,
        brandedLinkLabel(url, title),
        hostMaxW,
        16,
        "600 16px 'Space Grotesk', sans-serif",
      ),
      hostColX,
      hostRowTop + 116,
    );
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.font = "500 14px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(
        g,
        "ILWIR · NO EGO. JUST ILWIR.",
        hostMaxW,
        14,
        "500 14px 'Space Grotesk', sans-serif",
      ),
      hostColX,
      hostRowTop + 144,
    );
  }

  // CTA pill — full width below both columns, never touches QR area
  // Outer gold halo
  g.save();
  roundRect(g, ctaCX - 3, ctaY - 3, ctaW + 6, ctaH + 6, 38);
  const goldEdge = g.createLinearGradient(ctaCX, ctaY, ctaCX + ctaW, ctaY);
  goldEdge.addColorStop(0, "#7A5A1E");
  goldEdge.addColorStop(0.5, "#F5D27A");
  goldEdge.addColorStop(1, "#7A5A1E");
  g.fillStyle = goldEdge;
  g.shadowColor = hexA(palette.accent, 0.85);
  g.shadowBlur = 48;
  g.fill();
  g.shadowBlur = 0;
  g.restore();
  // Body
  roundRect(g, ctaCX, ctaY, ctaW, ctaH, 36);
  const ctaGrad = g.createLinearGradient(ctaCX, ctaY, ctaCX + ctaW, ctaY);
  ctaGrad.addColorStop(0, palette.accent);
  ctaGrad.addColorStop(1, palette.glow);
  g.fillStyle = ctaGrad;
  g.fill();
  // Top inner highlight (glass)
  g.save();
  roundRect(g, ctaCX + 6, ctaY + 4, ctaW - 12, ctaH / 2 - 4, 30);
  const highlight = g.createLinearGradient(0, ctaY, 0, ctaY + ctaH / 2);
  highlight.addColorStop(0, "rgba(255,255,255,0.45)");
  highlight.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = highlight;
  g.fill();
  g.restore();
  // Diagonal shine sweep
  g.save();
  roundRect(g, ctaCX, ctaY, ctaW, ctaH, 36);
  g.clip();
  const sweep = g.createLinearGradient(ctaCX + ctaW * 0.15, ctaY, ctaCX + ctaW * 0.45, ctaY + ctaH);
  sweep.addColorStop(0, "rgba(255,255,255,0)");
  sweep.addColorStop(0.5, "rgba(255,255,255,0.35)");
  sweep.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sweep;
  g.fillRect(ctaCX + ctaW * 0.1, ctaY - 10, ctaW * 0.4, ctaH + 20);
  g.restore();
  // Label
  g.fillStyle = "#0a0a0a";
  g.font = "900 26px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("JOIN THE SESSION ›", ctaCX + ctaW / 2, ctaY + 46);
  g.textAlign = "left";

  // ── FOOTER container — protected row holding pillars + sponsors ─────
  // Drawn as a subtle glass strip so pillars and sponsors can never be
  // visually confused with content above; reserves its own vertical band.
  const footerTop = pillarY - 12;
  const footerBot = sponsorBaseline + 10;
  g.save();
  roundRect(g, cardX + 32, footerTop, cardW - 64, footerBot - footerTop, 20);
  g.fillStyle = "rgba(255,255,255,0.035)";
  g.fill();
  g.strokeStyle = hexA(palette.accent, 0.22);
  g.lineWidth = 1;
  g.stroke();
  g.restore();

  // Five-pillar strip — pinned to reserved zone (never collides with CTA/sponsors)
  drawPillarStrip(g, ctaCX, pillarY, ctaW, palette);
  void pillars;
  void tagline;

  // Sponsors (bottom anchor — centered, fits within card width)
  g.fillStyle = "rgba(255,255,255,0.42)";
  g.font = "600 13px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  const sponsorLine = `POWERED BY  ·  ${SPONSORS.join("  ·  ")}`;
  g.fillText(
    fitText(g, sponsorLine, cardW - 88, 13, "600 13px 'Space Grotesk', sans-serif"),
    cardX + cardW / 2,
    sponsorBaseline,
  );
  g.textAlign = "left";

  return new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b!), "image/png", 0.95));
}

function drawCone(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  topW: number,
  h: number,
  color: string,
) {
  g.save();
  const grad = g.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(x - 40, y);
  g.lineTo(x + 40, y);
  g.lineTo(x + topW, y + h);
  g.lineTo(x - topW, y + h);
  g.closePath();
  g.fill();
  g.restore();
}

/* ── Luxury background helpers ─────────────────────────────────────── */

function drawCarbonWeave(g: CanvasRenderingContext2D, W: number, H: number) {
  g.save();
  g.globalAlpha = 0.06;
  g.strokeStyle = "#ffffff";
  g.lineWidth = 1;
  const step = 6;
  for (let y = 0; y < H; y += step) {
    g.beginPath();
    g.moveTo(0, y);
    g.lineTo(W, y);
    g.stroke();
  }
  g.globalAlpha = 0.04;
  for (let x = 0; x < W; x += step) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, H);
    g.stroke();
  }
  g.restore();
}

function drawGoldSheen(g: CanvasRenderingContext2D, W: number, H: number) {
  g.save();
  const top = g.createLinearGradient(0, 0, 0, 220);
  top.addColorStop(0, "rgba(245,210,122,0.18)");
  top.addColorStop(0.5, "rgba(201,161,76,0.10)");
  top.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = top;
  g.fillRect(0, 0, W, 220);
  const bot = g.createLinearGradient(0, H - 220, 0, H);
  bot.addColorStop(0, "rgba(0,0,0,0)");
  bot.addColorStop(0.6, "rgba(201,161,76,0.08)");
  bot.addColorStop(1, "rgba(245,210,122,0.16)");
  g.fillStyle = bot;
  g.fillRect(0, H - 220, W, 220);
  g.restore();
}

function drawIslamicPattern(g: CanvasRenderingContext2D, W: number, H: number, glow: string) {
  g.save();
  g.globalAlpha = 0.07;
  g.strokeStyle = glow;
  g.lineWidth = 1;
  const tile = 180;
  for (let y = -tile; y < H + tile; y += tile) {
    for (let x = -tile; x < W + tile; x += tile) {
      const cx = x + tile / 2;
      const cy = y + tile / 2;
      const r = 38;
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.closePath();
      g.stroke();
    }
  }
  g.restore();
}

function drawParticles(g: CanvasRenderingContext2D, W: number, H: number, glow: string) {
  g.save();
  let seed = 1337;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() * 2.4 + 0.6;
    const a = 0.1 + rnd() * 0.25;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fillStyle = hexA(glow, a);
    g.shadowColor = hexA(glow, 0.6);
    g.shadowBlur = 12;
    g.fill();
  }
  g.shadowBlur = 0;
  g.restore();
}

function drawGoldCorners(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.save();
  const grad = g.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, "#F5D27A");
  grad.addColorStop(0.5, "#C9A14C");
  grad.addColorStop(1, "#7A5A1E");
  g.strokeStyle = grad;
  g.lineWidth = 3;
  g.shadowColor = "rgba(245,210,122,0.55)";
  g.shadowBlur = 14;
  const L = 64;
  g.beginPath();
  g.moveTo(x, y + r + L);
  g.arcTo(x, y, x + r + L, y, r);
  g.stroke();
  g.beginPath();
  g.moveTo(x + w - r - L, y);
  g.arcTo(x + w, y, x + w, y + r + L, r);
  g.stroke();
  g.beginPath();
  g.moveTo(x + w, y + h - r - L);
  g.arcTo(x + w, y + h, x + w - r - L, y + h, r);
  g.stroke();
  g.beginPath();
  g.moveTo(x + r + L, y + h);
  g.arcTo(x, y + h, x, y + h - r - L, r);
  g.stroke();
  g.restore();
}

function drawPillarStrip(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  palette: { accent: string; glow: string },
) {
  const n = FIVE_PILLARS.length;
  const chipW = (w - 12 * (n - 1)) / n;
  const chipH = 52;
  for (let i = 0; i < n; i++) {
    const cx = x + i * (chipW + 12);
    roundRect(g, cx, y, chipW, chipH, 14);
    g.save();
    const fill = g.createLinearGradient(cx, y, cx, y + chipH);
    fill.addColorStop(0, "rgba(255,255,255,0.05)");
    fill.addColorStop(1, "rgba(255,255,255,0.015)");
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = hexA(palette.accent, 0.45);
    g.lineWidth = 1;
    g.stroke();
    g.restore();
    g.fillStyle = "#F5D27A";
    g.font = "700 22px serif";
    g.textAlign = "center";
    g.fillText(FIVE_PILLARS[i].glyph, cx + chipW / 2, y + 26);
    g.fillStyle = hexA(palette.glow, 0.95);
    g.font = "800 12px 'Space Grotesk', sans-serif";
    g.fillText(FIVE_PILLARS[i].label, cx + chipW / 2, y + 46);
  }
  g.textAlign = "left";
}

function truncate(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
}
export function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/* Trim text by character with ellipsis until it fits the given pixel width. */
function fitText(
  g: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  _fallbackPx: number,
  font: string,
): string {
  const prev = g.font;
  g.font = font;
  let s = text;
  if (g.measureText(s).width <= maxW) {
    g.font = prev;
    return s;
  }
  while (s.length > 1 && g.measureText(s + "…").width > maxW) {
    s = s.slice(0, -1);
  }
  g.font = prev;
  return s + "…";
}

/* ── Canvas helpers ────────────────────────────────────────────────── */
export function hexA(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(
    h.length === 3
      ? h
          .split("")
          .map((x) => x + x)
          .join("")
      : h,
    16,
  );
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${a})`;
}

function roundRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrapText(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lh: number,
  maxLines: number,
) {
  const words = text.split(" ");
  let line = "";
  let cy = y;
  let lines = 0;
  for (let i = 0; i < words.length && lines < maxLines; i++) {
    const test = line ? `${line} ${words[i]}` : words[i];
    const w = g.measureText(test).width;
    if (w > maxW && line) {
      g.fillText(line, x, cy);
      line = words[i];
      cy += lh;
      lines++;
    } else if (w > maxW && !line) {
      // Single word too long — break it character by character across lines
      let chunk = "";
      for (let j = 0; j < words[i].length && lines < maxLines; j++) {
        const testChunk = chunk + words[i][j];
        if (g.measureText(testChunk).width > maxW && chunk) {
          g.fillText(chunk, x, cy);
          chunk = words[i][j];
          cy += lh;
          lines++;
        } else {
          chunk = testChunk;
        }
      }
      line = chunk;
    } else {
      line = test;
    }
  }
  if (lines < maxLines && line) g.fillText(line, x, cy);
}

function drawInfoRow(
  g: CanvasRenderingContext2D,
  icon: string,
  text: string,
  x: number,
  y: number,
  palette: { accent: string },
) {
  g.font = "40px serif";
  g.fillStyle = "#fff";
  g.fillText(icon, x, y);
  g.fillStyle = "rgba(255,255,255,0.92)";
  g.font = "500 32px 'Space Grotesk', sans-serif";
  g.fillText(text, x + 60, y - 4);
  // accent rule
  g.fillStyle = hexA(palette.accent, 0.5);
  g.fillRect(x, y + 18, 36, 2);
}

/* Client-side QR via the bundled `qrcode` lib (no network round-trip,
 * same renderer as PlayerShareSheet). Falls back to a placeholder square
 * only if local generation fails. */
async function drawQR(
  g: CanvasRenderingContext2D,
  url: string,
  x: number,
  y: number,
  size: number,
) {
  // white backing
  roundRect(g, x - 12, y - 12, size + 24, size + 24, 18);
  g.fillStyle = "#fff";
  g.fill();
  try {
    const dataUrl = await QRCode.toDataURL(url, {
      width: size,
      margin: 0,
      errorCorrectionLevel: "M",
      color: { dark: "#050707", light: "#FFFFFF" },
    });
    const img = await loadImage(dataUrl);
    g.drawImage(img, x, y, size, size);
  } catch {
    g.fillStyle = "#111";
    g.fillRect(x, y, size, size);
    g.fillStyle = "#fff";
    g.font = "600 18px sans-serif";
    g.textAlign = "center";
    g.fillText("QR", x + size / 2, y + size / 2);
    g.textAlign = "left";
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
export function brandedLinkLabel(url: string, _title?: string): string {
  try {
    const u = new URL(url);
    // Show the real, shareable link exactly as users will type/paste it —
    // host + path (no protocol, no query/hash), e.g. "ilwirsports.app/join/padel-doubles".
    const host = u.host.replace(/^www\./, "");
    const path = u.pathname.replace(/\/+$/, "");
    return `${host}${path}`;
  } catch {
    return url;
  }
}
