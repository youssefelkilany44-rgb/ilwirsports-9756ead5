/**
 * Premium 9:16 invite image generator (client-only).
 *
 * Cinematic Islamic-athletic luxury aesthetic — deep emerald, matte black,
 * metallic gold, neon emerald glow, glassmorphism, stadium lighting,
 * sporty motion streaks, ILWIR pillars watermark, QR + sponsor lockup.
 *
 * Renders to a 1080x1920 canvas as image/jpeg.
 */

import QRCode from "qrcode";

export type InviteImageInput = {
  // Core
  title: string;
  sport?: string | null;
  venue?: string | null;
  when?: string | null;
  host?: string | null;
  spotsLeft?: number | null;
  emoji?: string;
  url: string;
  caption?: string;

  // Extended (all optional — back-compatible with existing callers)
  city?: string | null;
  distanceKm?: number | null;
  level?: string | null; // beginner / intermediate / advanced / pro
  visibility?: string | null; // public / private / club / unlisted
  sessionType?: string | null; // casual / competitive / training
  playFormat?: string | null; // 5v5 / 11v11
  gender?: string | null; // any / male / female
  isFree?: boolean | null;
  feeLabel?: string | null; // "RM 25" etc
  hostPlaying?: boolean | null;
  photographer?: boolean | null;
  clubOnly?: boolean | null;
  badges?: string[]; // optional explicit override
  pillarLine?: string | null; // override ILWIR pillar line
  sponsorLabel?: string | null; // default "LITTLE EGYPT SHOP"
  startAt?: string | null; // ISO — drives live countdown + motion intensity
};

/* ───────── sport vibe routing ───────── */

export type SportVibe =
  | "football-stadium"
  | "futsal-indoor"
  | "badminton-speed"
  | "basketball-urban"
  | "padel-club"
  | "tennis-club"
  | "running-trail"
  | "cricket-pitch"
  | "volley-beach"
  | "generic-luxury";

function sportVibe(sport?: string | null, playFormat?: string | null): SportVibe {
  const s = (sport ?? "").toLowerCase();
  const f = (playFormat ?? "").toLowerCase();
  if (s.includes("futsal")) return "futsal-indoor";
  if (s.includes("foot") || s.includes("soccer")) {
    // 5v5/7v7 lean indoor neon; 9v9/11v11 = stadium
    if (/^(5v5|7v7|4v4|6v6)/.test(f)) return "futsal-indoor";
    return "football-stadium";
  }
  if (s.includes("bad")) return "badminton-speed";
  if (s.includes("basket")) return "basketball-urban";
  if (s.includes("pad")) return "padel-club";
  if (s.includes("tennis")) return "tennis-club";
  if (s.includes("run") || s.includes("track") || s.includes("hike")) return "running-trail";
  if (s.includes("cricket")) return "cricket-pitch";
  if (s.includes("volley")) return "volley-beach";
  return "generic-luxury";
}

/* ───────── canvas helpers ───────── */

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) break;
    } else if (ctx.measureText(test).width > maxWidth && !line) {
      // Single word too long — break it character by character across lines
      let chunk = "";
      for (const ch of w) {
        const testChunk = chunk + ch;
        if (ctx.measureText(testChunk).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
          if (lines.length === maxLines) break;
        } else {
          chunk = testChunk;
        }
      }
      if (lines.length >= maxLines) break;
      line = chunk;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    while (ctx.measureText(last + "…").width > maxWidth && last.length > 0) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = last + "…";
  }
  return lines;
}

/* ───────── badge derivation ───────── */

const PILLAR_LINES = [
  "No ego. Just ILWIR.",
  "Play with ikhlas.",
  "Lead with workrate.",
  "Built for the ummah.",
  "Presence over hype.",
  "Barakah meets competition.",
];

function deriveBadges(i: InviteImageInput): string[] {
  if (i.badges && i.badges.length) return i.badges.slice(0, 10);
  const out: string[] = [];
  // Fee
  if (i.isFree === true) out.push("FREE");
  else if (i.isFree === false || i.feeLabel) out.push("PAID");
  // Access
  if (i.visibility === "private") out.push("PRIVATE");
  else if (i.visibility === "club" || i.clubOnly) out.push("CLUB ONLY");
  else out.push("OPEN");
  // Skill
  if (i.level) {
    const lv = i.level.toLowerCase();
    if (lv.startsWith("beg")) out.push("BEGINNER");
    else if (lv.startsWith("int")) out.push("INTERMEDIATE");
    else if (lv.startsWith("adv")) out.push("ADVANCED");
    else if (lv.startsWith("pro")) out.push("PRO");
    else out.push(i.level.toUpperCase());
  }
  // Gender
  if (i.gender === "male") out.push("MEN ONLY");
  else if (i.gender === "female") out.push("WOMEN ONLY");
  else if (i.gender) out.push("MIXED");
  // Vibe
  if (i.sessionType) {
    const st = i.sessionType.toLowerCase();
    if (st.includes("casual")) out.push("CASUAL");
    else if (st.includes("comp") || st.includes("pro")) out.push("PRO");
    else if (st.includes("train")) out.push("TRAINING");
    else out.push(i.sessionType.toUpperCase());
  }
  // Roles
  if (i.hostPlaying) out.push("HOST PLAYING");
  if (i.photographer) out.push("PHOTOGRAPHER");
  // Format
  if (i.playFormat) out.push(i.playFormat.toUpperCase());
  // Urgency from spots
  if (i.spotsLeft === 0) out.push("WAITLIST");
  else if (i.spotsLeft != null && i.spotsLeft <= 2) out.push("LAST SPOTS");
  return out.slice(0, 10);
}

function badgeTone(label: string): "emerald" | "gold" | "rose" | "pearl" {
  const u = label.toUpperCase();
  if (/(PRO|ADVANCED|HOT|FIRE|11V11|HOST|PHOTOG|LAST SPOTS|WAITLIST)/.test(u)) return "gold";
  if (/(PRIVATE|WOMEN|MEN ONLY|CLUB)/.test(u)) return "rose";
  if (/(FREE|OPEN|MIXED|CASUAL|BEGINNER|TRAINING)/.test(u)) return "emerald";
  return "pearl";
}

function formatCountdown(ms: number): { label: string; live: boolean } {
  if (ms <= 0) return { label: "LIVE NOW", live: true };
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  if (d > 0) return { label: `${d}D ${h}H ${m}M`, live: false };
  if (h > 0) return { label: `${h}H ${m}M ${ss.toString().padStart(2, "0")}S`, live: false };
  return { label: `${m.toString().padStart(2, "0")}:${ss.toString().padStart(2, "0")}`, live: false };
}

/**
 * Parse + validate an ISO startAt string. Always treated as a UTC instant
 * regardless of viewer's local timezone — timezone-agnostic math, like the
 * rewards countdown invariant (see src/test/countdown.test.ts).
 *
 * Returns null for missing, malformed, or absurd values (>10y past/future)
 * so callers can fall back to a generic "LIVE INVITE" chip and still render
 * a usable image.
 */
export function parseStartAt(value: string | null | undefined): {
  ms: number;
  iso: string;
} | null {
  if (!value || typeof value !== "string") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  const drift = Math.abs(ms - Date.now());
  if (drift > 10 * 365 * 86400_000) return null; // sanity cap
  return { ms, iso: new Date(ms).toISOString() };
}

/* ───────── visual ornaments ───────── */

function paintBaseAtmosphere(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Deep emerald-onyx gradient base
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, "#02160f");
  base.addColorStop(0.5, "#040d09");
  base.addColorStop(1, "#0a0604");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);

  // Emerald + gold blooms
  const g1 = ctx.createRadialGradient(180, 220, 60, 180, 220, 1200);
  g1.addColorStop(0, "rgba(16,185,129,0.55)");
  g1.addColorStop(0.4, "rgba(16,185,129,0.18)");
  g1.addColorStop(1, "rgba(16,185,129,0)");
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, W, H);

  const g2 = ctx.createRadialGradient(W - 120, H - 280, 60, W - 120, H - 280, 1300);
  g2.addColorStop(0, "rgba(212,175,55,0.45)");
  g2.addColorStop(0.45, "rgba(212,175,55,0.12)");
  g2.addColorStop(1, "rgba(212,175,55,0)");
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, W, H);
}

function paintStadiumBeams(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  const beam = ctx.createLinearGradient(-W, 0, W, 0);
  beam.addColorStop(0, "rgba(125,231,163,0)");
  beam.addColorStop(0.5, "rgba(125,231,163,0.14)");
  beam.addColorStop(1, "rgba(125,231,163,0)");
  ctx.fillStyle = beam;
  for (let i = -3; i <= 3; i++) ctx.fillRect(-W, i * 260, W * 2, 80);
  ctx.restore();
}

function paintCourtGrid(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  color = "rgba(125,231,163,0.05)",
  step = 60,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += step) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y < H; y += step) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }
}

function paintIndoorNeonCourt(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Bold neon court markings — center circle + halfway line
  ctx.save();
  ctx.strokeStyle = "rgba(125,231,163,0.18)";
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(W / 2, H / 2, 280, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke();
  // Penalty arcs
  ctx.beginPath(); ctx.arc(W / 2, 240, 140, 0, Math.PI); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, H - 240, 140, Math.PI, 0); ctx.stroke();
  ctx.restore();
  paintCourtGrid(ctx, W, H, "rgba(125,231,163,0.06)", 80);
}

function paintRadarRings(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  for (let r = 80; r < 900; r += 90) {
    ctx.strokeStyle = `rgba(125,231,163,${0.18 - r * 0.00015})`;
    ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  }
  // Sweep wedge
  const grad = ctx.createRadialGradient(cx, cy, 20, cx, cy, 900);
  grad.addColorStop(0, "rgba(125,231,163,0.30)");
  grad.addColorStop(1, "rgba(125,231,163,0)");
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, 900, -Math.PI / 2.6, -Math.PI / 5); ctx.closePath(); ctx.fill();
  ctx.restore();
}

function paintFloatingFootballs(ctx: CanvasRenderingContext2D, W: number, H: number, seed: number) {
  ctx.save();
  ctx.font = "72px 'Apple Color Emoji','Segoe UI Emoji', sans-serif";
  ctx.globalAlpha = 0.18;
  for (let i = 0; i < 7; i++) {
    const x = ((i * 271 + seed) % (W - 120)) + 40;
    const y = ((i * 433 + seed * 7) % (H - 200)) + 100;
    ctx.fillText("⚽", x, y);
  }
  ctx.restore();
}

function paintSpeedTrails(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // Badminton: long arc trails
  ctx.save();
  ctx.globalAlpha = 0.55;
  for (let i = 0; i < 8; i++) {
    const x0 = (i * 213) % W;
    const y0 = (i * 311) % H;
    const x1 = x0 + 360 + (i * 41) % 200;
    const y1 = y0 - 220 - (i * 17) % 140;
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, "rgba(125,231,163,0)");
    grad.addColorStop(0.6, "rgba(244,208,99,0.6)");
    grad.addColorStop(1, "rgba(125,231,163,0)");
    ctx.strokeStyle = grad;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, y0 - 320, x1, y1);
    ctx.stroke();
  }
  ctx.restore();
}

function paintHalftone(ctx: CanvasRenderingContext2D, W: number, H: number, step = 24) {
  ctx.save();
  ctx.fillStyle = "rgba(244,208,99,0.20)";
  for (let y = 0; y < H; y += step) {
    for (let x = 0; x < W; x += step) {
      const d = Math.hypot(x - W / 2, y - H / 2);
      const r = Math.max(0.4, 2.6 - d / 600);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

function paintTacticalPattern(ctx: CanvasRenderingContext2D, W: number, H: number) {
  // X's and O's chalk lines
  ctx.save();
  ctx.strokeStyle = "rgba(244,208,99,0.18)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    const x = (i * 197) % W;
    const y = (i * 313) % H;
    ctx.beginPath();
    if (i % 2 === 0) {
      ctx.arc(x, y, 14, 0, Math.PI * 2);
    } else {
      ctx.moveTo(x - 12, y - 12); ctx.lineTo(x + 12, y + 12);
      ctx.moveTo(x + 12, y - 12); ctx.lineTo(x - 12, y + 12);
    }
    ctx.stroke();
  }
  // dashed routes
  ctx.setLineDash([12, 12]);
  ctx.strokeStyle = "rgba(125,231,163,0.20)";
  for (let i = 0; i < 5; i++) {
    ctx.beginPath();
    ctx.moveTo(80, 400 + i * 220);
    ctx.bezierCurveTo(360, 200 + i * 220, 700, 600 + i * 220, W - 80, 380 + i * 220);
    ctx.stroke();
  }
  ctx.restore();
}

function paintGlassClubPattern(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  ctx.strokeStyle = "rgba(125,231,163,0.10)";
  ctx.lineWidth = 1;
  for (let x = -H; x < W; x += 90) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + H, H);
    ctx.stroke();
  }
  ctx.restore();
}

function paintScanLines(ctx: CanvasRenderingContext2D, W: number, H: number, intensity = 0.06) {
  ctx.save();
  ctx.globalAlpha = intensity;
  ctx.fillStyle = "#7ce7a3";
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.restore();
}

function paintSportMotif(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  vibe: SportVibe,
  seed: number,
) {
  switch (vibe) {
    case "football-stadium":
      paintStadiumBeams(ctx, W, H);
      paintRadarRings(ctx, W / 2, H / 2);
      paintFloatingFootballs(ctx, W, H, seed);
      paintTacticalPattern(ctx, W, H);
      paintCourtGrid(ctx, W, H);
      break;
    case "futsal-indoor":
      paintIndoorNeonCourt(ctx, W, H);
      paintScanLines(ctx, W, H, 0.09);
      paintFloatingFootballs(ctx, W, H, seed);
      break;
    case "badminton-speed":
      paintSpeedTrails(ctx, W, H);
      paintCourtGrid(ctx, W, H, "rgba(244,208,99,0.05)", 50);
      paintScanLines(ctx, W, H, 0.05);
      break;
    case "basketball-urban":
      paintHalftone(ctx, W, H);
      paintStadiumBeams(ctx, W, H);
      paintCourtGrid(ctx, W, H, "rgba(244,208,99,0.06)", 70);
      break;
    case "padel-club":
    case "tennis-club":
      paintGlassClubPattern(ctx, W, H);
      paintCourtGrid(ctx, W, H, "rgba(125,231,163,0.06)", 90);
      paintRadarRings(ctx, W / 2, H * 0.35);
      break;
    case "running-trail":
      paintStadiumBeams(ctx, W, H);
      paintRadarRings(ctx, W * 0.2, H * 0.7);
      paintCourtGrid(ctx, W, H);
      break;
    case "cricket-pitch":
      paintTacticalPattern(ctx, W, H);
      paintCourtGrid(ctx, W, H);
      break;
    case "volley-beach":
      paintSpeedTrails(ctx, W, H);
      paintHalftone(ctx, W, H, 30);
      break;
    default:
      paintStadiumBeams(ctx, W, H);
      paintCourtGrid(ctx, W, H);
  }
}

function paintBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  vibe: SportVibe,
  seed: number,
) {
  paintBaseAtmosphere(ctx, W, H);
  paintSportMotif(ctx, W, H, vibe, seed);

  // Giant blurred "ILWIR" metallic watermark
  ctx.save();
  ctx.globalAlpha = 0.1;
  const wm = ctx.createLinearGradient(0, 400, 0, 1500);
  wm.addColorStop(0, "#d4af37");
  wm.addColorStop(0.5, "#7ce7a3");
  wm.addColorStop(1, "#0c3a26");
  ctx.fillStyle = wm;
  ctx.font = "900 480px Inter, system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 12);
  ctx.textAlign = "center";
  ctx.filter = "blur(2px)";
  ctx.fillText("ILWIR", 0, 0);
  ctx.filter = "none";
  ctx.restore();

  // 5 pillars vertical watermark strip (right edge)
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = "#7ce7a3";
  ctx.font = "800 18px Inter, system-ui, sans-serif";
  ctx.textBaseline = "top";
  ctx.translate(W - 38, 240);
  ctx.rotate(Math.PI / 2);
  ctx.fillText("IMAN  ·  LEADERSHIP  ·  WORKRATE  ·  IKHLAS  ·  RESPECT", 0, 0);
  ctx.restore();

  // Particle dust
  ctx.save();
  for (let i = 0; i < 90; i++) {
    const x = (i * 73) % W;
    const y = (i * 191) % H;
    const r = 0.6 + ((i * 13) % 5) * 0.4;
    ctx.fillStyle = i % 3 === 0 ? "rgba(244,208,99,0.6)" : "rgba(125,231,163,0.45)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Vignette
  const vg = ctx.createRadialGradient(W / 2, H / 2, W * 0.4, W / 2, H / 2, W);
  vg.addColorStop(0, "rgba(0,0,0,0)");
  vg.addColorStop(1, "rgba(0,0,0,0.7)");
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);

  // Inner metallic border
  const borderGrad = ctx.createLinearGradient(0, 0, W, H);
  borderGrad.addColorStop(0, "rgba(244,208,99,0.55)");
  borderGrad.addColorStop(0.5, "rgba(125,231,163,0.45)");
  borderGrad.addColorStop(1, "rgba(244,208,99,0.55)");
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 3;
  roundRect(ctx, 32, 32, W - 64, H - 64, 56);
  ctx.stroke();
}

function drawGlassPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r = 32,
  tone: "emerald" | "gold" = "emerald",
) {
  // Outer glow
  ctx.save();
  ctx.shadowColor = tone === "gold" ? "rgba(244,208,99,0.45)" : "rgba(16,185,129,0.45)";
  ctx.shadowBlur = 40;
  ctx.fillStyle = "rgba(255,255,255,0.04)";
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.restore();

  // Inner gradient
  const g = ctx.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, "rgba(255,255,255,0.07)");
  g.addColorStop(1, "rgba(255,255,255,0.02)");
  ctx.fillStyle = g;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();

  // Metallic stroke
  const sg = ctx.createLinearGradient(x, y, x + w, y + h);
  if (tone === "gold") {
    sg.addColorStop(0, "rgba(244,208,99,0.85)");
    sg.addColorStop(0.5, "rgba(212,175,55,0.35)");
    sg.addColorStop(1, "rgba(244,208,99,0.85)");
  } else {
    sg.addColorStop(0, "rgba(125,231,163,0.75)");
    sg.addColorStop(0.5, "rgba(16,185,129,0.35)");
    sg.addColorStop(1, "rgba(125,231,163,0.75)");
  }
  ctx.strokeStyle = sg;
  ctx.lineWidth = 2;
  roundRect(ctx, x, y, w, h, r);
  ctx.stroke();

  // Top sheen
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, x, y, w, h, r);
  ctx.clip();
  const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.4);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h * 0.4);
  ctx.restore();
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  tone: "emerald" | "gold" | "rose" | "pearl",
): number {
  ctx.font = "800 22px Inter, system-ui, sans-serif";
  const padX = 20;
  const h = 46;
  const tw = ctx.measureText(label).width;
  const w = tw + padX * 2;

  const palette = {
    emerald: { fill: "rgba(16,185,129,0.18)", stroke: "rgba(125,231,163,0.9)", text: "#7ce7a3", glow: "rgba(16,185,129,0.55)" },
    gold:    { fill: "rgba(212,175,55,0.20)", stroke: "rgba(244,208,99,0.95)", text: "#f4d063", glow: "rgba(244,208,99,0.55)" },
    rose:    { fill: "rgba(244,63,94,0.18)",  stroke: "rgba(251,113,133,0.9)", text: "#fda4af", glow: "rgba(244,63,94,0.5)" },
    pearl:   { fill: "rgba(255,255,255,0.10)",stroke: "rgba(255,255,255,0.7)", text: "#ffffff", glow: "rgba(255,255,255,0.35)" },
  }[tone];

  ctx.save();
  ctx.shadowColor = palette.glow;
  ctx.shadowBlur = 18;
  ctx.fillStyle = palette.fill;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1.5;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.stroke();

  ctx.fillStyle = palette.text;
  ctx.textBaseline = "middle";
  ctx.fillText(label, x + padX, y + h / 2 + 1);
  return w;
}

function drawBadgeRow(
  ctx: CanvasRenderingContext2D,
  badges: string[],
  x: number,
  y: number,
  maxWidth: number,
  maxLines: number = 2,
) {
  const gap = 10;
  const lineH = 56;
  const font = "800 22px Inter, system-ui, sans-serif";
  ctx.font = font;

  // Measure all candidates first so we can decide what fits within maxLines.
  type Item = { label: string; w: number };
  const measured: Item[] = badges.map((b) => ({
    label: b,
    w: ctx.measureText(b).width + 40,
  }));

  // Greedy pack into lines; anything that overflows the last line collapses
  // into a single "+N" chip on the trailing edge, then ellipsis-trim any
  // individual badge that is wider than maxWidth.
  const lines: Item[][] = [[]];
  let lineW = 0;
  let dropped = 0;
  for (let i = 0; i < measured.length; i++) {
    let item = measured[i];
    if (item.w > maxWidth) {
      // Ellipsis-trim oversize single badge so it still fits on one line.
      let label = item.label;
      while (label.length > 1 && ctx.measureText(label + "…").width + 40 > maxWidth) {
        label = label.slice(0, -1);
      }
      item = { label: label + "…", w: ctx.measureText(label + "…").width + 40 };
    }
    const next = lineW + (lineW > 0 ? gap : 0) + item.w;
    if (next > maxWidth) {
      if (lines.length >= maxLines) {
        dropped = measured.length - i;
        break;
      }
      lines.push([item]);
      lineW = item.w;
    } else {
      lines[lines.length - 1].push(item);
      lineW = next;
    }
  }

  if (dropped > 0) {
    const more = `+${dropped}`;
    const moreW = ctx.measureText(more).width + 40;
    const last = lines[lines.length - 1];
    // Make space for the overflow chip on the last line.
    let used = last.reduce((a, it) => a + it.w, 0) + gap * Math.max(0, last.length - 1);
    while (last.length > 0 && used + gap + moreW > maxWidth) {
      const popped = last.pop()!;
      used -= popped.w + gap;
      dropped++;
    }
    last.push({ label: `+${dropped}`, w: ctx.measureText(`+${dropped}`).width + 40 });
  }

  let cy = y;
  for (const ln of lines) {
    let cx = x;
    for (const it of ln) {
      drawBadge(ctx, cx, cy, it.label, badgeTone(it.label));
      cx += it.w + gap;
    }
    cy += lineH;
  }
  return cy;
}

async function renderQrToCanvas(text: string, size: number): Promise<HTMLCanvasElement> {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  await QRCode.toCanvas(c, text, {
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
    color: {
      dark: "#04140d",
      light: "#f4f1e6",
    },
  });
  return c;
}

/* ───────── main render ───────── */

export async function generateInviteImage(
  input: InviteImageInput,
): Promise<Blob> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;

  const seed = Math.abs(
    (input.url + (input.title ?? "")).split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7),
  );
  const vibe = sportVibe(input.sport, input.playFormat);
  paintBackground(ctx, W, H, vibe, seed);

  /* ── Top header strip ── */
  ctx.textBaseline = "top";

  // Brand chip — ILWIR SPORTS
  const brandLabel = "ILWIR SPORTS";
  ctx.font = "900 26px Inter, system-ui, sans-serif";
  const bw = ctx.measureText(brandLabel).width + 80;
  drawGlassPanel(ctx, 80, 96, bw, 70, 36, "emerald");
  // pulsing dot
  ctx.fillStyle = "#7ce7a3";
  ctx.beginPath();
  ctx.arc(110, 131, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(125,231,163,0.25)";
  ctx.beginPath();
  ctx.arc(110, 131, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4f1e6";
  ctx.fillText(brandLabel, 134, 119);

  // Countdown chip (right) — live indicator if started, otherwise STARTS IN.
  // Uses parseStartAt for tz-agnostic validation; falls back gracefully if
  // startAt is missing or malformed so the image always renders.
  const parsed = parseStartAt(input.startAt);
  const cd = parsed
    ? formatCountdown(parsed.ms - Date.now())
    : { label: "LIVE INVITE", live: true };
  const cdPrefix = cd.live ? "● " : "STARTS IN ";
  const cdLabel = cd.live ? cd.label : cdPrefix + cd.label;
  ctx.font = "900 22px Inter, system-ui, sans-serif";
  const lw = ctx.measureText(cdLabel).width + 60;
  drawGlassPanel(ctx, W - 80 - lw, 96, lw, 70, 36, cd.live ? "emerald" : "gold");
  // pulsing dot
  if (cd.live) {
    ctx.fillStyle = "rgba(125,231,163,0.30)";
    ctx.beginPath(); ctx.arc(W - 80 - lw + 28, 131, 16, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7ce7a3";
    ctx.beginPath(); ctx.arc(W - 80 - lw + 28, 131, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#7ce7a3";
    ctx.fillText(cd.label, W - 80 - lw + 48, 121);
  } else {
    ctx.fillStyle = "#f4d063";
    ctx.fillText(cdLabel, W - 80 - lw + 30, 121);
  }

  /* ── Hero sport + title ── */
  // Sport overline
  if (input.sport) {
    ctx.fillStyle = "#f4d063";
    ctx.font = "900 32px Inter, system-ui, sans-serif";
    ctx.fillText(input.sport.toUpperCase(), 96, 220);
    // Gold rule under it
    ctx.fillStyle = "rgba(244,208,99,0.6)";
    ctx.fillRect(96, 268, 90, 3);
  }

  // Big emoji at right edge of hero
  const emoji = input.emoji ?? "🔥";
  ctx.save();
  ctx.font = "180px 'Apple Color Emoji','Segoe UI Emoji', sans-serif";
  ctx.textBaseline = "top";
  ctx.shadowColor = "rgba(16,185,129,0.6)";
  ctx.shadowBlur = 40;
  ctx.fillText(emoji, W - 260, 200);
  ctx.restore();

  // Title — massive, italic feel
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 96px Inter, system-ui, sans-serif";
  const titleLines = wrap(ctx, input.title.toUpperCase(), W - 200, 3);
  let y = 300;
  for (const ln of titleLines) {
    // text shadow for cinematic depth
    ctx.save();
    ctx.shadowColor = "rgba(16,185,129,0.45)";
    ctx.shadowBlur = 20;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(ln, 96, y);
    ctx.restore();
    y += 100;
  }

  // Session type subtitle
  if (input.sessionType) {
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ctx.font = "700 26px Inter, system-ui, sans-serif";
    ctx.fillText(input.sessionType.toUpperCase() + " · ILWIR SESSION", 96, y + 6);
    y += 44;
  }

  // AI caption — italic gold quote
  if (input.caption) {
    ctx.fillStyle = "#f4d063";
    ctx.font = "italic 700 34px Inter, system-ui, sans-serif";
    const capLines = wrap(ctx, `"${input.caption}"`, W - 200, 3);
    y += 22;
    for (const ln of capLines) {
      ctx.fillText(ln, 96, y);
      y += 46;
    }
  }

  // Pillar line
  const pillarSeed =
    Math.abs(
      (input.url + (input.title ?? "")).split("").reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7),
    ) % PILLAR_LINES.length;
  const pillar = input.pillarLine ?? PILLAR_LINES[pillarSeed];
  ctx.fillStyle = "rgba(125,231,163,0.85)";
  ctx.font = "800 22px Inter, system-ui, sans-serif";
  y += 14;
  ctx.fillText(pillar.toUpperCase(), 96, y);
  y += 40;

  /* ── Badges ── */
  const badges = deriveBadges(input);
  if (badges.length) {
    y = drawBadgeRow(ctx, badges, 96, y + 8, W - 192) + 12;
  }

  /* ── Info card (glass panel with grid of details) ── */
  const infoX = 80;
  const infoW = W - 160;
  const infoH = 420;
  const infoY = Math.min(y + 16, H - 800);
  drawGlassPanel(ctx, infoX, infoY, infoW, infoH, 32, "gold");

  const rows: Array<[string, string]> = [];
  if (input.when) rows.push(["WHEN", input.when]);
  if (input.venue) rows.push(["VENUE", input.venue]);
  if (input.city) rows.push(["CITY", input.city]);
  if (input.host) rows.push(["HOST", input.host]);
  if (input.level) rows.push(["LEVEL", input.level.toUpperCase()]);
  if (input.playFormat) rows.push(["FORMAT", input.playFormat.toUpperCase()]);
  if (input.spotsLeft != null && input.spotsLeft >= 0)
    rows.push(["SPOTS", input.spotsLeft === 0 ? "WAITLIST" : `${input.spotsLeft} LEFT`]);
  if (input.feeLabel) rows.push(["FEE", input.feeLabel]);
  else if (input.isFree === true) rows.push(["FEE", "FREE"]);
  if (input.distanceKm != null)
    rows.push(["DISTANCE", `${input.distanceKm.toFixed(1)} KM`]);
  if (input.visibility)
    rows.push(["ACCESS", input.visibility.toUpperCase()]);

  // 2-column grid layout
  const colGap = 24;
  const cellW = (infoW - 60 - colGap) / 2;
  const cellH = 96;
  const visibleRows = rows.slice(0, 8);
  for (let i = 0; i < visibleRows.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = infoX + 30 + col * (cellW + colGap);
    const cy = infoY + 30 + row * cellH;
    // mini divider
    ctx.fillStyle = "rgba(244,208,99,0.4)";
    ctx.fillRect(cx, cy, 24, 3);
    // label
    ctx.fillStyle = "rgba(125,231,163,0.85)";
    ctx.font = "800 20px Inter, system-ui, sans-serif";
    ctx.fillText(visibleRows[i][0], cx, cy + 12);
    // value
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 28px Inter, system-ui, sans-serif";
    const vLines = wrap(ctx, visibleRows[i][1], cellW - 8, 2);
    let vy = cy + 38;
    for (const ln of vLines) {
      ctx.fillText(ln, cx, vy);
      vy += 32;
    }
  }

  /* ── Bottom area: QR + CTA ── */
  const bottomY = H - 360;

  // QR tile (left)
  const qrSize = 240;
  const qrTileW = qrSize + 48;
  const qrTileH = qrSize + 80;
  const qrX = 80;
  const qrY = bottomY;
  drawGlassPanel(ctx, qrX, qrY, qrTileW, qrTileH, 28, "gold");

  try {
    const qrCanvas = await renderQrToCanvas(input.url, qrSize);
    // White-ish backing
    ctx.fillStyle = "#f4f1e6";
    roundRect(ctx, qrX + 24, qrY + 24, qrSize, qrSize, 14);
    ctx.fill();
    ctx.drawImage(qrCanvas, qrX + 24, qrY + 24, qrSize, qrSize);
  } catch {
    // ignore QR errors
  }

  // QR caption
  ctx.fillStyle = "#f4d063";
  ctx.font = "900 18px Inter, system-ui, sans-serif";
  ctx.fillText("SCAN TO JOIN", qrX + 24, qrY + qrSize + 36);

  // CTA + URL block (right of QR)
  const ctaX = qrX + qrTileW + 24;
  const ctaW = W - 80 - ctaX;
  const ctaH = qrTileH;
  drawGlassPanel(ctx, ctaX, qrY, ctaW, ctaH, 28, "emerald");

  // Concentric glowing pulse rings around CTA hotspot
  const pulseX = ctaX + 50;
  const pulseY = qrY + 56;
  ctx.save();
  ctx.shadowColor = "rgba(125,231,163,0.9)";
  ctx.shadowBlur = 30;
  const ringRadii = [22, 38, 56, 78];
  ringRadii.forEach((r, idx) => {
    ctx.strokeStyle = `rgba(125,231,163,${0.7 - idx * 0.16})`;
    ctx.lineWidth = idx === 0 ? 3 : 2;
    ctx.beginPath();
    ctx.arc(pulseX, pulseY, r, 0, Math.PI * 2);
    ctx.stroke();
  });
  ctx.shadowBlur = 0;
  // core dot
  ctx.fillStyle = "#7ce7a3";
  ctx.beginPath(); ctx.arc(pulseX, pulseY, 11, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // CTA label adapts to countdown
  const ctaTopLabel = cd.live ? "LIVE NOW" : `STARTS IN ${cd.label}`;
  ctx.fillStyle = "#7ce7a3";
  ctx.font = "900 22px Inter, system-ui, sans-serif";
  ctx.fillText(ctaTopLabel, ctaX + 100, qrY + 46);

  ctx.fillStyle = "#ffffff";
  ctx.font = "900 56px Inter, system-ui, sans-serif";
  ctx.fillText("TAP TO", ctaX + 30, qrY + 90);
  ctx.fillStyle = "#7ce7a3";
  ctx.fillText("JOIN →", ctaX + 30, qrY + 152);

  // URL line
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = "600 18px Inter, system-ui, sans-serif";
  const shortUrl = input.url.replace(/^https?:\/\//, "").slice(0, 36);
  ctx.fillText(shortUrl, ctaX + 30, qrY + ctaH - 40);

  /* ── Sponsor lockup ── */
  const sponsorH = 88;
  const sponsorY = H - 96 - sponsorH / 2;
  drawGlassPanel(ctx, 80, sponsorY - 12, W - 160, sponsorH, 28, "gold");

  // "POWERED BY" overline
  ctx.fillStyle = "rgba(244,208,99,0.85)";
  ctx.font = "800 16px Inter, system-ui, sans-serif";
  ctx.fillText("POWERED BY", 120, sponsorY + 4);

  // Sponsor name with metallic gradient
  const sponsor = (input.sponsorLabel ?? "LITTLE EGYPT SHOP").toUpperCase();
  ctx.font = "900 32px Inter, system-ui, sans-serif";
  const grad = ctx.createLinearGradient(120, sponsorY, 120, sponsorY + 60);
  grad.addColorStop(0, "#fef3c7");
  grad.addColorStop(0.5, "#f4d063");
  grad.addColorStop(1, "#a47917");
  ctx.fillStyle = grad;
  ctx.fillText(sponsor, 120, sponsorY + 28);

  // Right-side ILWIR mark
  ctx.fillStyle = "rgba(125,231,163,0.85)";
  ctx.font = "900 28px Inter, system-ui, sans-serif";
  const ilwirMark = "ILWIR ✦";
  const mw = ctx.measureText(ilwirMark).width;
  ctx.fillText(ilwirMark, W - 120 - mw, sponsorY + 30);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("toBlob failed"))),
      "image/jpeg",
      0.92,
    );
  });
}

/* ───────── Cache for generated invite images ───────── */

type CachedInvite = { blob: Blob; objectUrl: string };
const inviteImageCache = new Map<string, CachedInvite>();
const MAX_CACHE = 24;

function cacheKey(input: InviteImageInput) {
  return JSON.stringify([
    input.url,
    input.title,
    input.sport ?? "",
    input.venue ?? "",
    input.when ?? "",
    input.host ?? "",
    input.spotsLeft ?? -1,
    input.emoji ?? "",
    input.caption ?? "",
    input.city ?? "",
    input.distanceKm ?? -1,
    input.level ?? "",
    input.visibility ?? "",
    input.sessionType ?? "",
    input.playFormat ?? "",
    input.gender ?? "",
    input.isFree ?? null,
    input.feeLabel ?? "",
    input.hostPlaying ?? null,
    input.photographer ?? null,
    input.clubOnly ?? null,
    (input.badges ?? []).join("|"),
    input.pillarLine ?? "",
    input.sponsorLabel ?? "",
    // Cache invalidation:
    //  1) Normalized startAt ISO → if startAt changes at all (reschedule,
    //     fix typo, missing→set), the key changes immediately. Invalid
    //     values collapse to "" so they share a key with the fallback chip.
    //  2) Minute bucket → refreshes ticking countdown over time.
    //  Both factors are independent so neither alone causes false hits.
    parseStartAt(input.startAt)?.iso ?? "",
    input.startAt ? Math.floor(Date.now() / 60_000) : 0,
  ]);
}

export async function getCachedInviteImage(
  input: InviteImageInput,
): Promise<CachedInvite> {
  const key = cacheKey(input);
  const hit = inviteImageCache.get(key);
  if (hit) return hit;
  const blob = await generateInviteImage(input);
  const objectUrl = URL.createObjectURL(blob);
  const entry: CachedInvite = { blob, objectUrl };
  inviteImageCache.set(key, entry);
  if (inviteImageCache.size > MAX_CACHE) {
    const firstKey = inviteImageCache.keys().next().value;
    if (firstKey) {
      const evicted = inviteImageCache.get(firstKey);
      if (evicted) URL.revokeObjectURL(evicted.objectUrl);
      inviteImageCache.delete(firstKey);
    }
  }
  return entry;
}

export function clearInviteImageCache() {
  for (const v of inviteImageCache.values()) URL.revokeObjectURL(v.objectUrl);
  inviteImageCache.clear();
}

/* ───────── WhatsApp share (unchanged behaviour) ───────── */

export type ShareMethod =
  | "web-share-image"
  | "web-share-text"
  | "desktop-web-fallback"
  | "mobile-download-fallback";

export type ShareResult = {
  method: ShareMethod;
  hadImage: boolean;
};

function isDesktop() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return !/Android|iPhone|iPad|iPod|Mobile/i.test(ua);
}

export async function shareInviteToWhatsApp(
  input: InviteImageInput,
  fullText: string,
  preloaded?: Blob | null,
): Promise<ShareResult> {
  let blob: Blob | null = null;
  try {
    blob = preloaded ?? (await getCachedInviteImage(input)).blob;
  } catch {
    blob = null;
  }

  const nav = navigator as Navigator & {
    canShare?: (d: { files?: File[] }) => boolean;
    share?: (d: { files?: File[]; text?: string; title?: string }) => Promise<void>;
  };

  if (blob && !isDesktop()) {
    const file = new File([blob], "ilwir-invite.jpg", { type: "image/jpeg" });
    if (nav.canShare?.({ files: [file] }) && nav.share) {
      try {
        await nav.share({ files: [file], text: fullText, title: input.title });
        return { method: "web-share-image", hadImage: true };
      } catch {
        // user cancelled or failed → continue to fallbacks
      }
    }
  }

  let downloaded = false;
  if (blob) {
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "ilwir-invite.jpg";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      downloaded = true;
    } catch {
      // ignore
    }
  }

  const encoded = encodeURIComponent(fullText);
  if (isDesktop()) {
    const wa = `https://web.whatsapp.com/send?text=${encoded}`;
    window.open(wa, "_blank", "noopener,noreferrer");
    return { method: "desktop-web-fallback", hadImage: downloaded };
  }
  const wa = `https://wa.me/?text=${encoded}`;
  window.open(wa, "_blank", "noopener,noreferrer");
  return {
    method: downloaded ? "mobile-download-fallback" : "web-share-text",
    hadImage: downloaded,
  };
}
