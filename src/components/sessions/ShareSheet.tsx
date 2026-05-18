import { useEffect, useMemo, useRef, useState } from "react";
import {
  Calendar,
  Copy,
  Share2,
  Loader2,
  Sparkles,
  Eye,
  Check,
  MapPin,
  Clock,
  Users,
  Zap,
  ShieldCheck,
  Download,
  Link2,
  MessageCircle,
  Instagram,
  ImageIcon,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { buildIcs, downloadIcs } from "@/lib/ics";
import { tap, transitions } from "@/lib/motion";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";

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
  { label: "IMAN",       glyph: "☾" },  // crescent
  { label: "LEADERSHIP", glyph: "✦" },  // honor star
  { label: "WORKRATE",   glyph: "⚡" }, // lightning
  { label: "IKHLAS",     glyph: "◇" },  // diamond
  { label: "RESPECT",    glyph: "⛨" },  // shield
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

/* Sport-aware atmosphere: palette + tagline pool + mood key.
 *   football  → STADIUM   (deep emerald field glow + spotlight pillars)
 *   basketball→ ARENA     (warm orange floodlights + halo)
 *   badminton → SPEED     (emerald speed-trail streaks)
 *   futsal    → INDOOR    (cool teal indoor cinematic)
 */
type Mood = "stadium" | "arena" | "speed" | "indoor";
type Palette = { accent: string; glow: string; label: string; mood: Mood };
function sportPalette(sport: string | null | undefined): Palette {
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
  arena:   ["Bright lights. Quiet hearts.", "Run the floor with ikhlas.", "Elite mindset."],
  speed:   ["Every shuttle. Full intent.", "Sharp feet. Soft heart.", "Play with barakah."],
  indoor:  ["Indoor cinema. Outdoor brotherhood.", "Tight courts. Tight bonds.", "Lead with discipline."],
};

type SessionLite = {
  id: string;
  title: string;
  description?: string | null;
  venue_address?: string | null;
  venue_name?: string | null;
  start_at: string;
  end_at?: string | null;
  capacity?: number | null;
  sports?: { name?: string | null } | null;
  host?: { display_name?: string | null } | null;
  skill_level?: string | null;
  min_skill?: string | null;
  tags?: string[] | null;
  photographer?: boolean | null;
};

function fmtWhen(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: "long" });
  const date = d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const time = d.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
  return { day, date, time, full: `${day} • ${time}` };
}

function sportEmoji(sport: string | null | undefined) {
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
type SessionState = "upcoming" | "live" | "completed";
function deriveState(session: SessionLite): SessionState {
  const now = Date.now();
  const start = new Date(session.start_at).getTime();
  const end = session.end_at
    ? new Date(session.end_at).getTime()
    : start + 90 * 60 * 1000;
  if (now < start) return "upcoming";
  if (now <= end) return "live";
  return "completed";
}

/* Deep-link validator: always returns an absolute, well-formed session URL.
 * Falls back to the canonical production URL when window is unavailable. */
const PROD_ORIGIN = "https://ilwirsports.com";
function buildSessionUrl(sessionId: string): string {
  const id = (sessionId ?? "").trim();
  if (!id) throw new Error("Missing session id");
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : PROD_ORIGIN;
  const candidate = `${origin.replace(/\/+$/, "")}/sessions/${encodeURIComponent(id)}`;
  try {
    // Throws on malformed URLs; guarantees the caller receives a valid link.
    return new URL(candidate).toString();
  } catch {
    return `${PROD_ORIGIN}/sessions/${encodeURIComponent(id)}`;
  }
}

function ctaForState(state: SessionState): string {
  if (state === "live") return "Live now — drop in:";
  if (state === "completed") return "Session ended — catch the next one:";
  return "Join the session:";
}

function buildWhatsAppCaption(
  session: SessionLite,
  url: string,
  opts: { isHost?: boolean; posterAttached?: boolean; state?: SessionState } = {},
) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const tagline = pick(TAGLINES);
  const host = session.host?.display_name?.trim();
  const state = opts.state ?? deriveState(session);
  const stateBadge =
    state === "live" ? "🔴 LIVE NOW\n" : state === "completed" ? "✅ Session ended\n" : "";
  const lead = opts.isHost
    ? `${emoji} I'm hosting an ILWIR session — come run with us`
    : `${emoji} Join me on ILWIR Sports`;
  const hostLine = host
    ? opts.isHost
      ? `👤 Hosted by ${host} (me)\n`
      : `👤 Hosted by ${host}\n`
    : "";
  const posterLine = opts.posterAttached
    ? `🎨 Poster attached\n`
    : `📝 Text-only invite (no poster)\n`;
  return (
    `${stateBadge}${lead}\n` +
    `${session.title} • ${sport}\n` +
    `${hostLine}` +
    `📍 ${venue}\n` +
    `🕒 ${when.day} • ${when.time}\n` +
    `${posterLine}` +
    `\nBuilt on:\nWorkrate • Brotherhood • Respect\n\n` +
    `${tagline}\n\n` +
    `${ctaForState(state)}\n${url}`
  );
}

function buildCopyMessage(
  session: SessionLite,
  url: string,
  opts: { isHost?: boolean; state?: SessionState } = {},
) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const host = session.host?.display_name?.trim();
  const state = opts.state ?? deriveState(session);
  const stateBadge =
    state === "live" ? "🔴 LIVE NOW\n\n" : state === "completed" ? "✅ Session ended\n\n" : "";
  const intro = opts.isHost
    ? `${emoji} I'm hosting an ILWIR session — join the brotherhood.`
    : `${emoji} You're invited to join our ILWIR session.`;
  const hostBlock = host
    ? opts.isHost
      ? `\n👤 Hosted by:\n${host} (me)\n`
      : `\n👤 Hosted by:\n${host}\n`
    : "";
  return (
    `${stateBadge}${intro}\n\n` +
    `Session:\n${session.title}${sport ? ` • ${sport}` : ""}\n` +
    `${hostBlock}\n` +
    `📍 Venue:\n${venue}\n\n` +
    `🕒 Time:\n${when.day} • ${when.time}\n\n` +
    `Built around:\nIman • Leadership • Workrate • Ikhlas • Respect\n\n` +
    `No ego. Just ILWIR.\n\n` +
    `${ctaForState(state)}\n${url}`
  );
}

/* ── Poster canvas renderer ────────────────────────────────────────────
 * Pure 2D canvas. No deps. Produces a 1080×1350 PNG (story aspect) —
 * ideal for WhatsApp status and IG-style sharing.
 */
/* Required-fields validator: produces a poster-ready, fully-typed view of
 * the session where every visible field has a safe fallback. Guarantees the
 * canvas can render without conditional gaps. */
function validateForPoster(session: SessionLite, joinedCount: number) {
  const sport = (session.sports?.name ?? "Session").trim() || "Session";
  const title = (session.title ?? "").trim() || "ILWIR Session";
  const venueName = session.venue_name?.trim() || null;
  const venueAddr = session.venue_address?.trim() || null;
  const venueLine = venueName ?? venueAddr ?? "Venue TBA";
  const capacity = Math.max(0, session.capacity ?? 0);
  const joined = Math.max(0, joinedCount);
  const slotsLeft = capacity > 0 ? Math.max(0, capacity - joined) : 0;
  const hostName = session.host?.display_name?.trim() || "ILWIR Host";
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

async function renderPoster(
  session: SessionLite,
  url: string,
  joinedCount: number,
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
  const { title, sport, venueName, venueAddr, venueLine, capacity, joined, slotsLeft, hostName, skill, tags, photographer } = v;
  const tagline = pick(SPORT_TAGLINES[palette.mood]);
  const pillars = pick(PILLARS);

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
    const longest = title
      .split(" ")
      .reduce((m, w) => Math.max(m, g.measureText(w).width), 0);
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
    mode = "wide"; rowH = 52; qrSize = 200; labelBand = 38; topGap = 28;
  } else if (available - infoNeeded(44) >= compactBottomBlock) {
    mode = "compact"; rowH = 44; qrSize = 180; labelBand = 32; topGap = 18;
  } else {
    mode = "stack"; rowH = 42; qrSize = 160; labelBand = 28; topGap = 14;
  }

  // ── STAGE 2: anchor zones bottom-up based on mode ───────────────────
  const pillarY = pillarTopWide;
  const panelW = qrSize + qrPad * 2;
  const panelH = qrSize + qrPad * 2 + labelBand;
  let ctaY: number;
  let panelX: number;
  let panelY: number;
  let hostRowTop: number;        // top of host strip (wide/compact) or single-line (stack)
  let bottomTop: number;         // hard ceiling for the info zone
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
  const capText = capacity > 0
    ? `${slotsLeft} slots left • ${joinedCount}/${capacity}`
    : "Open session";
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
    // eslint-disable-next-line no-console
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
      fitText(g, brandedLinkLabel(url, title), hostMaxW, 16, "600 16px 'Space Grotesk', sans-serif"),
      hostColX,
      hostRowTop + 116,
    );
    g.fillStyle = "rgba(255,255,255,0.45)";
    g.font = "500 14px 'Space Grotesk', sans-serif";
    g.fillText(
      fitText(g, "ILWIR · NO EGO. JUST ILWIR.", hostMaxW, 14, "500 14px 'Space Grotesk', sans-serif"),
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
  void pillars; void tagline;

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

  return new Promise<Blob>((resolve) =>
    c.toBlob((b) => resolve(b!), "image/png", 0.95),
  );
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
    g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
  }
  g.globalAlpha = 0.04;
  for (let x = 0; x < W; x += step) {
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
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
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.stroke();
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      g.closePath(); g.stroke();
    }
  }
  g.restore();
}

function drawParticles(g: CanvasRenderingContext2D, W: number, H: number, glow: string) {
  g.save();
  let seed = 1337;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  for (let i = 0; i < 70; i++) {
    const x = rnd() * W;
    const y = rnd() * H;
    const r = rnd() * 2.4 + 0.6;
    const a = 0.10 + rnd() * 0.25;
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
  g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number,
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
  g.beginPath(); g.moveTo(x, y + r + L); g.arcTo(x, y, x + r + L, y, r); g.stroke();
  g.beginPath(); g.moveTo(x + w - r - L, y); g.arcTo(x + w, y, x + w, y + r + L, r); g.stroke();
  g.beginPath(); g.moveTo(x + w, y + h - r - L); g.arcTo(x + w, y + h, x + w - r - L, y + h, r); g.stroke();
  g.beginPath(); g.moveTo(x + r + L, y + h); g.arcTo(x, y + h, x, y + h - r - L, r); g.stroke();
  g.restore();
}

function drawPillarStrip(
  g: CanvasRenderingContext2D, x: number, y: number, w: number,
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
function capitalize(s: string) {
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
function hexA(hex: string, a: number) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((x) => x + x).join("") : h, 16);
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

/* Lightweight QR: uses a public renderer (no extra deps).
 * Falls back to a placeholder square if the fetch fails. */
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
    const src = `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=0&data=${encodeURIComponent(url)}`;
    const img = await loadImage(src);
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

/* ── Component ─────────────────────────────────────────────────────── */
const tile =
  "relative flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-border bg-card py-3.5 text-[11px] font-semibold uppercase tracking-[0.18em] shadow-depth-1 transition-[border-color,box-shadow,background-color] duration-[var(--dur-base)] ease-[var(--ease-spring)]";

export function ShareSheet({
  session,
  isHost = false,
  joinedCount = 0,
}: {
  session: SessionLite;
  isHost?: boolean;
  joinedCount?: number;
}) {
  const url = buildSessionUrl(session.id);
  const state = deriveState(session);
  const [crafting, setCrafting] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const handleCalendar = () => {
    const tzid =
      Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
    const sport = session.sports?.name ?? "Session";
    const emoji = sportEmoji(session.sports?.name);
    // Multi-line venue: name, then each comma-separated address part on its own line
    const venueParts = [
      session.venue_name ?? null,
      ...((session.venue_address ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)),
    ].filter(Boolean) as string[];
    const venueBlock = venueParts.length
      ? venueParts.join("\n")
      : "Venue TBA";

    const skill = session.skill_level ?? session.min_skill ?? null;
    const tags = (session.tags ?? []).filter(Boolean);
    const notesLines = [
      `${emoji} ${sport} • ILWIR Sports`,
      "",
      session.description?.trim() || null,
      session.description ? "" : null,
      "📍 Venue:",
      venueBlock,
      "",
      `🕒 Timezone: ${tzid ?? "local"}`,
      skill ? `⚡ Skill: ${capitalize(skill)}` : null,
      session.photographer ? "📸 Photographer on-site" : null,
      tags.length ? `🏷  Tags: ${tags.map((t) => `#${t}`).join(" ")}` : null,
      "",
      pick(PILLARS),
      "",
      `Join the session: ${url}`,
    ].filter((l): l is string => l !== null);

    const ics = buildIcs({
      uid: session.id,
      title: `${emoji} ${session.title}`,
      description: notesLines.join("\n"),
      location: venueBlock.replace(/\n/g, ", "),
      start: new Date(session.start_at),
      end: session.end_at ? new Date(session.end_at) : null,
      url,
      tzid: tzid ?? null,
    });
    downloadIcs(
      `${session.title.replace(/\W+/g, "-").toLowerCase()}.ics`,
      ics,
    );
    toast.success("Added to calendar", {
      description: `${tzid ?? "Local"} time · reminder 1h before · venue notes included.`,
    });
  };

  /* Host and player both get Copy / WhatsApp / Calendar. */
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        buildCopyMessage(session, url, { isHost, state }),
      );
      toast.success(isHost ? "Host invite copied" : "Invitation copied", {
        description: isHost
          ? "Your hosted-session invite is ready to paste anywhere."
          : "Premium ILWIR invite ready to paste anywhere.",
      });
    } catch {
      toast.error("Couldn't copy — try again");
    }
  };

  const handleWhatsApp = async () => {
    setCrafting(true);
    try {
      const blob = await renderPoster(session, url, joinedCount);
      const file = new File([blob], `ilwir-${session.id}.png`, {
        type: "image/png",
      });
      // Prefer native share with image (mobile)
      const nav = navigator as Navigator & {
        canShare?: (data: { files?: File[] }) => boolean;
        share?: (data: ShareData & { files?: File[] }) => Promise<void>;
      };
      if (nav.canShare?.({ files: [file] }) && nav.share) {
        const caption = buildWhatsAppCaption(session, url, { state,
          isHost,
          posterAttached: true,
        });
        await nav.share({
          files: [file],
          text: caption,
          title: session.title,
        });
        toast.success(isHost ? "Host invite shared" : "Invite shared");
      } else {
        // Desktop fallback: download poster + open WhatsApp Web directly.
        // Avoid wa.me — on desktop it redirects to api.whatsapp.com which is
        // blocked inside many sandboxed/preview iframes (ERR_BLOCKED_BY_RESPONSE).
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = dlUrl;
        a.download = `ilwir-${session.id}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
        const caption = buildWhatsAppCaption(session, url, { state,
          isHost,
          posterAttached: true,
        });
        window.open(
          `https://web.whatsapp.com/send?text=${encodeURIComponent(caption)}`,
          "_blank",
          "noopener,noreferrer",
        );
        toast.success("Poster saved", {
          description: "Attach it in WhatsApp with the prepared caption.",
        });
      }
    } catch (e) {
      // User cancelled the native share sheet — close overlay silently, no fallback.
      const isAbort =
        e instanceof DOMException && (e.name === "AbortError" || e.name === "NotAllowedError");
      if (isAbort) {
        setCrafting(false);
        return;
      }
      console.error("[share.poster]", e);
      // Last resort: text-only caption (no poster) — still opens WhatsApp.
      const caption = buildWhatsAppCaption(session, url, { state,
        isHost,
        posterAttached: false,
      });
      const desktop = typeof navigator !== "undefined" &&
        !/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
      const waUrl = desktop
        ? `https://web.whatsapp.com/send?text=${encodeURIComponent(caption)}`
        : `https://wa.me/?text=${encodeURIComponent(caption)}`;
      window.open(waUrl, "_blank", "noopener,noreferrer");
      toast.message("Opened WhatsApp", {
        description: "Couldn't render poster — caption ready to send.",
      });
    } finally {
      // Always tear down the crafting overlay immediately, success or failure.
      setCrafting(false);
    }
  };

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleCopy}
          className={`${tile} text-mist hover:text-pearl hover:border-[var(--hairline-strong)]`}
        >
          <Copy className="h-4 w-4" /> Copy
        </motion.button>
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleWhatsApp}
          disabled={crafting}
          className={`${tile} text-emerald-glow hover:border-[var(--border-active-emerald)] hover:glow-emerald-sm disabled:opacity-80`}
        >
          {crafting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Share2 className="h-4 w-4" />
          )}
          WhatsApp
        </motion.button>
        <motion.button
          whileTap={tap}
          transition={transitions.spring}
          onClick={handleCalendar}
          className={`${tile} text-gold hover:border-[var(--border-active-gold)] hover:glow-gold-sm`}
        >
          <Calendar className="h-4 w-4" /> Calendar
        </motion.button>
      </div>

      {/* Preview tester — inspect Copy text, WhatsApp caption, and the poster */}
      <button
        type="button"
        onClick={() => setPreviewOpen(true)}
        className="mt-2 inline-flex items-center gap-1.5 self-start rounded-full border border-[var(--hairline-soft)] bg-card/60 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-[0.18em] text-mist transition-colors hover:text-pearl hover:border-[var(--hairline-strong)]"
      >
        <Eye className="h-3 w-3" /> Preview share
        <span className="ml-1 rounded-full border border-emerald/40 bg-emerald/10 px-1.5 py-0.5 text-[9px] tracking-wider text-emerald">
          {state.toUpperCase()}
        </span>
      </button>

      <SharePreviewDialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        session={session}
        url={url}
        isHost={isHost}
        joinedCount={joinedCount}
        state={state}
      />

      {/* Cinematic "crafting" overlay */}
      <AnimatePresence>
        {crafting && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="fixed inset-0 z-[80] grid place-items-center bg-background/85 backdrop-blur-xl"
            role="status"
            aria-live="polite"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 0.84, 0.32, 1] }}
              className="relative w-[88%] max-w-sm overflow-hidden rounded-3xl border border-[var(--border-active-emerald)] bg-card/80 px-6 py-7 text-center shadow-depth-3"
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 -z-10"
                style={{
                  background:
                    "radial-gradient(60% 80% at 50% 0%, color-mix(in oklab, var(--emerald-glow) 32%, transparent), transparent 70%)",
                }}
              />
              {/* luxury sweeping shimmer */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2"
                style={{
                  background:
                    "linear-gradient(115deg, transparent 35%, color-mix(in oklab, var(--emerald-glow) 28%, transparent) 50%, transparent 65%)",
                  filter: "blur(2px)",
                }}
                animate={{ x: ["0%", "260%"] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: [0.45, 0, 0.2, 1] }}
              />
              {/* gold hairline shimmer (rarer) */}
              <motion.div
                aria-hidden
                className="pointer-events-none absolute inset-y-0 -left-1/2 w-[30%]"
                style={{
                  background:
                    "linear-gradient(115deg, transparent 40%, rgba(212,175,55,0.18) 50%, transparent 60%)",
                }}
                animate={{ x: ["0%", "320%"] }}
                transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut", delay: 0.6 }}
              />
              <motion.div
                className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald/15 text-emerald"
                animate={{
                  boxShadow: [
                    "0 0 0 0 rgba(52,211,153,0.0)",
                    "0 0 32px 6px rgba(52,211,153,0.55)",
                    "0 0 0 0 rgba(52,211,153,0.0)",
                  ],
                  scale: [1, 1.04, 1],
                }}
                transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
              >
                <Sparkles className="h-6 w-6" />
              </motion.div>
              <p className="mt-4 text-[15px] font-bold tracking-tight text-pearl">
                Crafting your session invite…
              </p>
              <p className="mt-1 text-[11.5px] text-mist">
                Stadium lighting · emerald glow · gold accents
              </p>
              <div className="mx-auto mt-4 h-[3px] w-40 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  className="h-full w-1/3 rounded-full"
                  style={{
                    background:
                      "linear-gradient(90deg, transparent, #34D399, transparent)",
                  }}
                  animate={{ x: ["-100%", "320%"] }}
                  transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/* ── Share Preview Dialog ─────────────────────────────────────────────
 * Premium luxury invitation composer — cinematic banner, structured
 * metadata cards, branded link chip, tabbed share channels, rotating
 * CTA, and a true poster preview. Built to feel like an elite event
 * invitation, not a developer modal. */

type ShareChannel = "whatsapp" | "instagram" | "link" | "poster";

const CTA_ROTATION = [
  "Train with intention.",
  "Lead with ikhlas.",
  "Built for the Muslim athlete.",
  "No ego. Just ILWIR.",
  "Brotherhood through sport.",
];

const STATE_COPY: Record<SessionState, { label: string; tone: string; dot: string }> = {
  upcoming: {
    label: "UPCOMING",
    tone: "border-emerald/40 bg-emerald/10 text-emerald",
    dot: "bg-emerald",
  },
  live: {
    label: "LIVE NOW",
    tone: "border-rose-400/50 bg-rose-500/15 text-rose-200",
    dot: "bg-rose-400 animate-pulse",
  },
  completed: {
    label: "COMPLETED",
    tone: "border-mist/30 bg-mist/10 text-mist",
    dot: "bg-mist",
  },
};

function brandedLinkLabel(url: string, title: string): string {
  try {
    new URL(url);
    const slug =
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 28) || "session";
    return `ilwir.app/${slug}`;
  } catch {
    return url;
  }
}

function SharePreviewDialog({
  open,
  onOpenChange,
  session,
  url,
  isHost,
  joinedCount,
  state,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  session: SessionLite;
  url: string;
  isHost: boolean;
  joinedCount: number;
  state: SessionState;
}) {
  const [previewState, setPreviewState] = useState<SessionState>(state);
  const [posterUrl, setPosterUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [copied, setCopied] = useState<"link" | "wa" | "copy" | null>(null);
  const [channel, setChannel] = useState<ShareChannel>("whatsapp");
  const blobRef = useRef<Blob | null>(null);

  useEffect(() => {
    if (open) setPreviewState(state);
  }, [open, state]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRendering(true);
    setPosterUrl(null);
    renderPoster(session, url, joinedCount)
      .then((blob) => {
        if (cancelled) return;
        blobRef.current = blob;
        const u = URL.createObjectURL(blob);
        setPosterUrl(u);
      })
      .catch((e) => {
        console.error("[preview.poster]", e);
      })
      .finally(() => !cancelled && setRendering(false));
    return () => {
      cancelled = true;
      if (posterUrl) URL.revokeObjectURL(posterUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, session.id, joinedCount]);

  const palette = sportPalette(session.sports?.name);
  const emoji = sportEmoji(session.sports?.name);
  const when = fmtWhen(session.start_at);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const sport = session.sports?.name ?? "Session";
  const skill = session.skill_level ?? session.min_skill ?? null;
  const capacity = session.capacity ?? 0;
  const slotsLeft = capacity > 0 ? Math.max(0, capacity - joinedCount) : null;
  const stateInfo = STATE_COPY[previewState];

  const rotatingCta = useMemo(() => {
    const seed = (session.id ?? "").split("").reduce((a, c) => a + c.charCodeAt(0), 0);
    return CTA_ROTATION[seed % CTA_ROTATION.length];
  }, [session.id]);

  const copyText = useMemo(
    () => buildCopyMessage(session, url, { isHost, state: previewState }),
    [session, url, isHost, previewState],
  );
  const waCaption = useMemo(
    () =>
      buildWhatsAppCaption(session, url, {
        isHost,
        posterAttached: !!posterUrl,
        state: previewState,
      }),
    [session, url, isHost, posterUrl, previewState],
  );

  const brandedLink = brandedLinkLabel(url, session.title);

  const handleCopy = async (kind: "link" | "wa" | "copy", text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      toast.success(`${label} copied`);
      setTimeout(() => setCopied((c) => (c === kind ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy");
    }
  };

  const downloadPoster = () => {
    if (!blobRef.current) return;
    const u = URL.createObjectURL(blobRef.current);
    const a = document.createElement("a");
    a.href = u;
    a.download = `ilwir-${session.id}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
    toast.success("Poster saved");
  };

  const states: SessionState[] = ["upcoming", "live", "completed"];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 overflow-hidden rounded-3xl border border-emerald/25 bg-gradient-to-b from-[#03110b] via-[#050807] to-[#020403] p-0 shadow-[0_30px_80px_-20px_rgba(16,185,129,0.35)]"
      >
        <DialogHeader className="sr-only">
          <DialogTitle>Share preview — {session.title}</DialogTitle>
          <DialogDescription>
            Premium share composer with WhatsApp, Instagram, link, and poster channels.
          </DialogDescription>
        </DialogHeader>

        {/* Sticky cinematic header */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 0.84, 0.32, 1] }}
          className="relative shrink-0 overflow-hidden rounded-t-3xl border-b border-emerald/15 px-5 pb-4 pt-5 sm:px-7 sm:pt-6"
        >
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-10"
            style={{
              background: `radial-gradient(120% 80% at 50% 0%, ${hexA(palette.glow, 0.32)}, transparent 65%), radial-gradient(60% 60% at 100% 100%, rgba(212,175,55,0.12), transparent 70%)`,
            }}
          />
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-px"
            style={{
              background: `linear-gradient(90deg, transparent, ${palette.accent}, transparent)`,
            }}
          />

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] ${stateInfo.tone}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${stateInfo.dot}`} />
              {stateInfo.label}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-pearl/15 bg-pearl/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-pearl/85">
              {emoji} {sport}
            </span>
            {skill && (
              <span className="inline-flex items-center gap-1 rounded-full border border-gold/30 bg-gold/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-gold">
                <Zap className="h-3 w-3" /> {capitalize(skill)}
              </span>
            )}
            {isHost && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald/30 bg-emerald/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald">
                <ShieldCheck className="h-3 w-3" /> Host
              </span>
            )}
          </div>

          <h2 className="mt-3 break-words font-display text-[22px] font-black leading-[1.1] tracking-tight text-pearl sm:text-[28px]">
            {session.title}
          </h2>
          <p className="mt-1 text-[11.5px] italic leading-snug text-pearl/65">
            "{rotatingCta}"
          </p>
        </motion.section>

        {/* Scrollable body */}
        <div
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain [scrollbar-width:thin] [-webkit-overflow-scrolling:touch]"
          style={{ scrollbarGutter: "stable" }}
        >
          {/* State selector */}
          <section className="flex items-center justify-between gap-2 px-5 pt-4 sm:px-7">
            <span className="text-[9.5px] font-semibold uppercase tracking-[0.22em] text-mist/70">
              Preview as
            </span>
            <div className="flex flex-wrap gap-1 rounded-full border border-pearl/10 bg-black/30 p-1 backdrop-blur">
              {states.map((s) => (
                <button
                  key={s}
                  onClick={() => setPreviewState(s)}
                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] transition-all ${
                    previewState === s
                      ? "bg-emerald/20 text-emerald shadow-[0_0_12px_-2px_rgba(52,211,153,0.5)]"
                      : "text-mist/70 hover:text-pearl"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </section>

          {/* Stat grid */}
          <section className="grid grid-cols-2 gap-2 px-5 pt-4 sm:grid-cols-4 sm:px-7">
            <StatTile icon={<MapPin className="h-3.5 w-3.5" />} label="Venue" value={venue} palette={palette} />
            <StatTile icon={<Clock className="h-3.5 w-3.5" />} label="Time" value={`${when.day} • ${when.time}`} palette={palette} />
            <StatTile
              icon={<Users className="h-3.5 w-3.5" />}
              label="Joined"
              value={capacity > 0 ? `${joinedCount}/${capacity}` : `${joinedCount} in`}
              sub={slotsLeft != null && slotsLeft > 0 ? `${slotsLeft} spots left` : capacity > 0 ? "Full" : "Open"}
              palette={palette}
            />
            <StatTile
              icon={<Sparkles className="h-3.5 w-3.5" />}
              label="Pillars"
              value="ILWIR Built"
              sub="Iman · Workrate · Ikhlas"
              palette={palette}
            />
          </section>

          {/* Branded link chip */}
          <section className="px-5 pt-4 sm:px-7">
            <button
              type="button"
              onClick={() => handleCopy("link", url, "Link")}
              className="group flex w-full items-center gap-3 rounded-2xl border border-emerald/25 bg-gradient-to-r from-emerald/[0.08] to-emerald/[0.03] px-3.5 py-3 text-left transition-all hover:border-emerald/40"
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-emerald/30 bg-emerald/15 text-emerald">
                <Link2 className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[9.5px] font-bold uppercase tracking-[0.22em] text-emerald/80">
                  Verified ILWIR link
                </span>
                <span className="block truncate font-mono text-[12.5px] font-semibold text-pearl">
                  {brandedLink}
                </span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald/30 bg-emerald/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald">
                {copied === "link" ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </span>
            </button>
          </section>

          {/* Channel tabs */}
          <section className="px-5 pt-4 sm:px-7">
            <div className="flex gap-1 overflow-x-auto rounded-2xl border border-pearl/10 bg-black/40 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <ChannelTab id="whatsapp" active={channel} setActive={setChannel} icon={<MessageCircle className="h-3.5 w-3.5" />} label="WhatsApp" />
              <ChannelTab id="instagram" active={channel} setActive={setChannel} icon={<Instagram className="h-3.5 w-3.5" />} label="Story" />
              <ChannelTab id="link" active={channel} setActive={setChannel} icon={<Copy className="h-3.5 w-3.5" />} label="Copy" />
              <ChannelTab id="poster" active={channel} setActive={setChannel} icon={<ImageIcon className="h-3.5 w-3.5" />} label="Poster" />
            </div>
          </section>

          {/* Channel content */}
          <section className="px-5 pb-6 pt-4 sm:px-7">
            <AnimatePresence mode="wait">
              {channel === "whatsapp" && (
                <motion.div
                  key="wa"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={waCaption}
                    badge={posterUrl ? "🎨 Poster attached" : rendering ? "Rendering poster…" : "Text only"}
                    badgeTone={posterUrl ? "emerald" : "mist"}
                    onCopy={() => handleCopy("wa", waCaption, "Caption")}
                    copied={copied === "wa"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "instagram" && (
                <motion.div
                  key="ig"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={waCaption}
                    badge="Story-ready · 9:16 poster + caption"
                    badgeTone="gold"
                    onCopy={() => handleCopy("wa", waCaption, "Caption")}
                    copied={copied === "wa"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "link" && (
                <motion.div
                  key="copy"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <FormattedPreviewCard
                    text={copyText}
                    badge="Full formatted message"
                    badgeTone="emerald"
                    onCopy={() => handleCopy("copy", copyText, "Message")}
                    copied={copied === "copy"}
                    palette={palette}
                  />
                </motion.div>
              )}
              {channel === "poster" && (
                <motion.div
                  key="poster"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.22 }}
                >
                  <div className="relative grid place-items-center overflow-hidden rounded-2xl border border-emerald/20 bg-gradient-to-br from-black via-[#03110b] to-black p-3 sm:p-4">
                    {rendering && (
                      <div className="flex flex-col items-center gap-2 py-12 text-mist">
                        <Loader2 className="h-5 w-5 animate-spin text-emerald" />
                        <span className="text-[11px] font-semibold uppercase tracking-[0.22em]">
                          Crafting poster…
                        </span>
                      </div>
                    )}
                    {posterUrl && !rendering && (
                      <motion.img
                        initial={{ opacity: 0, scale: 0.98 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.35 }}
                        src={posterUrl}
                        alt="Session poster preview"
                        className="h-auto max-h-[48vh] w-full max-w-[320px] rounded-xl object-contain shadow-[0_20px_50px_-10px_rgba(16,185,129,0.4)]"
                      />
                    )}
                    {!posterUrl && !rendering && (
                      <div className="py-12 text-center text-[11px] font-semibold uppercase tracking-[0.22em] text-mist">
                        Poster unavailable — text fallback ready
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </section>
        </div>

        {/* Sticky footer with primary action + safe-area inset */}
        <footer
          className="shrink-0 border-t border-emerald/15 bg-gradient-to-b from-black/40 to-[#020403] px-5 pt-3 sm:px-7"
          style={{ paddingBottom: "max(env(safe-area-inset-bottom), 0.75rem)" }}
        >
          {channel === "poster" && posterUrl && (
            <button
              onClick={downloadPoster}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-full border border-gold/40 bg-gradient-to-r from-gold/15 to-gold/5 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-gold shadow-[0_8px_24px_-8px_rgba(212,175,55,0.5)] transition-colors hover:bg-gold/15"
            >
              <Download className="h-3.5 w-3.5" /> Save Poster .png
            </button>
          )}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-bold uppercase tracking-[0.28em] text-emerald/80">
                ILWIR Sports · Little Egypt Shop
              </p>
              <p className="mt-0.5 truncate text-[11px] italic text-pearl/70">
                Sessions built for the Muslim athlete.
              </p>
            </div>
            <Sparkles className="h-4 w-4 shrink-0 text-gold" />
          </div>
        </footer>
      </DialogContent>
    </Dialog>
  );
}

function StatTile({
  icon,
  label,
  value,
  sub,
  palette,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  palette: Palette;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-pearl/10 bg-gradient-to-br from-white/[0.03] to-white/[0.01] px-3 py-2.5 backdrop-blur">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-6 -top-6 h-16 w-16 rounded-full opacity-30 blur-2xl"
        style={{ background: palette.accent }}
      />
      <div className="flex items-center gap-1.5 text-[9.5px] font-bold uppercase tracking-[0.2em] text-emerald/85">
        <span className="text-emerald">{icon}</span>
        {label}
      </div>
      <div className="mt-1 truncate text-[12.5px] font-semibold text-pearl">{value}</div>
      {sub && <div className="mt-0.5 truncate text-[10px] text-mist/80">{sub}</div>}
    </div>
  );
}

function ChannelTab({
  id,
  active,
  setActive,
  icon,
  label,
}: {
  id: ShareChannel;
  active: ShareChannel;
  setActive: (c: ShareChannel) => void;
  icon: React.ReactNode;
  label: string;
}) {
  const isActive = active === id;
  return (
    <button
      onClick={() => setActive(id)}
      className={`relative flex min-w-[78px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-[10.5px] font-bold uppercase tracking-[0.16em] transition-all ${
        isActive
          ? "bg-gradient-to-b from-emerald/25 to-emerald/10 text-emerald shadow-[inset_0_0_0_1px_rgba(52,211,153,0.35)]"
          : "text-mist/70 hover:text-pearl"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function FormattedPreviewCard({
  text,
  badge,
  badgeTone,
  onCopy,
  copied,
  palette,
}: {
  text: string;
  badge: string;
  badgeTone: "emerald" | "gold" | "mist";
  onCopy: () => void;
  copied: boolean;
  palette: Palette;
}) {
  const toneClass =
    badgeTone === "emerald"
      ? "border-emerald/30 bg-emerald/10 text-emerald"
      : badgeTone === "gold"
        ? "border-gold/30 bg-gold/10 text-gold"
        : "border-mist/25 bg-mist/10 text-mist";
  return (
    <div className="overflow-hidden rounded-2xl border border-pearl/10 bg-gradient-to-br from-white/[0.03] to-transparent">
      <div className="flex items-center justify-between gap-2 border-b border-pearl/10 px-3.5 py-2.5">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[9.5px] font-bold uppercase tracking-[0.22em] ${toneClass}`}
        >
          {badge}
        </span>
        <button
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald/30 bg-emerald/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald transition-colors hover:bg-emerald/15"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3" /> Copied
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" /> Copy
            </>
          )}
        </button>
      </div>
      <div
        className="max-h-72 overflow-y-auto px-4 py-3.5"
        style={{
          background: `linear-gradient(180deg, transparent, ${hexA(palette.accent, 0.04)})`,
        }}
      >
        <pre className="whitespace-pre-wrap break-words font-sans text-[12.5px] leading-relaxed text-pearl/90">
          {text}
        </pre>
      </div>
    </div>
  );
}
