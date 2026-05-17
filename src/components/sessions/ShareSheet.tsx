import { useState } from "react";
import { Calendar, Copy, Share2, Loader2, Sparkles } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { buildIcs, downloadIcs } from "@/lib/ics";
import { tap, transitions } from "@/lib/motion";

/* ── ILWIR brand bits ──────────────────────────────────────────────── */
const PILLARS = [
  "Iman • Leadership • Workrate • Ikhlas • Respect",
  "Workrate over hype",
  "Brotherhood through sport",
  "Play with ikhlas",
  "Lead with discipline",
  "Respect everyone",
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

/* Sport-aware accent palette for the generated poster */
function sportPalette(sport: string | null | undefined) {
  const s = (sport ?? "").toLowerCase();
  if (s.includes("basket"))
    return { accent: "#FF8A3D", glow: "#FFB070", label: "ARENA" };
  if (s.includes("badmin"))
    return { accent: "#3DF5B4", glow: "#7CFFD2", label: "SPEED" };
  if (s.includes("futsal"))
    return { accent: "#6CE7C8", glow: "#A7F3D9", label: "INDOOR" };
  // football / default
  return { accent: "#34D399", glow: "#86EFAC", label: "STADIUM" };
}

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
  tags?: string[] | null;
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

function buildWhatsAppCaption(session: SessionLite, url: string) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const tagline = pick(TAGLINES);
  return (
    `${emoji} Join me on ILWIR Sports\n` +
    `${session.title} • ${sport}\n` +
    `📍 ${venue}\n` +
    `🕒 ${when.day} • ${when.time}\n\n` +
    `Built on:\nWorkrate • Brotherhood • Respect\n\n` +
    `${tagline}\n\n` +
    `Join the session:\n${url}`
  );
}

function buildCopyMessage(session: SessionLite, url: string) {
  const when = fmtWhen(session.start_at);
  const sport = session.sports?.name ?? "Session";
  const emoji = sportEmoji(sport);
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  return (
    `${emoji} You're invited to join our ILWIR session.\n\n` +
    `Session:\n${session.title}${sport ? ` • ${sport}` : ""}\n\n` +
    `📍 Venue:\n${venue}\n\n` +
    `🕒 Time:\n${when.day} • ${when.time}\n\n` +
    `Built around:\nIman • Leadership • Workrate • Ikhlas • Respect\n\n` +
    `No ego. Just ILWIR.\n\n` +
    `Join now:\n${url}`
  );
}

/* ── Poster canvas renderer ────────────────────────────────────────────
 * Pure 2D canvas. No deps. Produces a 1080×1350 PNG (story aspect) —
 * ideal for WhatsApp status and IG-style sharing.
 */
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
  const venue = session.venue_name ?? session.venue_address ?? "Venue TBA";
  const sport = session.sports?.name ?? "Session";
  const capacity = session.capacity ?? 0;
  const slotsLeft = Math.max(0, capacity - joinedCount);
  const hostName = session.host?.display_name ?? "ILWIR Host";
  const tagline = pick(TAGLINES);
  const pillars = pick(PILLARS);

  // ── Background: cinematic black with subtle stadium glow
  const bg = g.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#050505");
  bg.addColorStop(0.55, "#0a0d0c");
  bg.addColorStop(1, "#000000");
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);

  // Stadium spotlight from above
  const spot = g.createRadialGradient(W / 2, -200, 100, W / 2, 400, 900);
  spot.addColorStop(0, hexA(palette.glow, 0.35));
  spot.addColorStop(0.5, hexA(palette.accent, 0.12));
  spot.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = spot;
  g.fillRect(0, 0, W, H);

  // Faint diagonal grid texture
  g.save();
  g.globalAlpha = 0.05;
  g.strokeStyle = palette.glow;
  g.lineWidth = 1;
  for (let i = -H; i < W; i += 40) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + H, H);
    g.stroke();
  }
  g.restore();

  // ── Glass card frame
  const pad = 60;
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;
  roundRect(g, cardX, cardY, cardW, cardH, 48);
  g.save();
  const cardBg = g.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  cardBg.addColorStop(0, "rgba(255,255,255,0.05)");
  cardBg.addColorStop(1, "rgba(255,255,255,0.02)");
  g.fillStyle = cardBg;
  g.fill();
  g.lineWidth = 2;
  g.strokeStyle = hexA(palette.accent, 0.45);
  g.shadowColor = hexA(palette.accent, 0.6);
  g.shadowBlur = 30;
  g.stroke();
  g.restore();

  // ── Header eyebrow
  g.fillStyle = hexA(palette.accent, 0.95);
  g.font = "700 22px 'Space Grotesk', system-ui, sans-serif";
  g.textAlign = "left";
  g.fillText(`ILWIR • ${palette.label} INVITE`, cardX + 50, cardY + 80);

  // Gold dot accent
  g.beginPath();
  g.arc(cardX + cardW - 60, cardY + 72, 7, 0, Math.PI * 2);
  g.fillStyle = "#D4AF37";
  g.shadowColor = "#D4AF37";
  g.shadowBlur = 18;
  g.fill();
  g.shadowBlur = 0;

  // ── Sport emoji & badge
  g.font = "120px serif";
  g.textAlign = "left";
  g.fillText(emoji, cardX + 50, cardY + 230);

  // ── Title (wrap to 2 lines)
  g.fillStyle = "#FFFFFF";
  g.font = "800 78px 'Space Grotesk', system-ui, sans-serif";
  wrapText(g, session.title, cardX + 50, cardY + 340, cardW - 100, 86, 2);

  // Sport tag
  g.fillStyle = hexA(palette.glow, 0.95);
  g.font = "600 30px 'Space Grotesk', sans-serif";
  g.fillText(sport.toUpperCase(), cardX + 50, cardY + 540);

  // ── Info rows
  const rowY = cardY + 620;
  drawInfoRow(g, "📅", `${when.day} • ${when.date}`, cardX + 50, rowY, palette);
  drawInfoRow(g, "🕒", when.time, cardX + 50, rowY + 70, palette);
  drawInfoRow(g, "📍", venue, cardX + 50, rowY + 140, palette);
  if (capacity > 0) {
    drawInfoRow(
      g,
      "👥",
      `${slotsLeft} slots left • ${joinedCount}/${capacity}`,
      cardX + 50,
      rowY + 210,
      palette,
    );
  }
  if (session.skill_level) {
    drawInfoRow(g, "⚡", session.skill_level, cardX + 50, rowY + 280, palette);
  }

  // ── Host strip
  const hostY = cardY + cardH - 380;
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.font = "500 22px 'Space Grotesk', sans-serif";
  g.fillText("HOSTED BY", cardX + 50, hostY);
  g.fillStyle = "#FFFFFF";
  g.font = "700 38px 'Space Grotesk', sans-serif";
  g.fillText(hostName, cardX + 50, hostY + 44);

  // ── QR (right side)
  const qrSize = 220;
  const qrX = cardX + cardW - qrSize - 50;
  const qrY = hostY - 30;
  await drawQR(g, url, qrX, qrY, qrSize);
  g.fillStyle = "rgba(255,255,255,0.6)";
  g.font = "500 18px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("SCAN TO JOIN", qrX + qrSize / 2, qrY + qrSize + 28);
  g.textAlign = "left";

  // ── CTA pill
  const ctaY = cardY + cardH - 230;
  const ctaW = cardW - 100;
  const ctaH = 86;
  roundRect(g, cardX + 50, ctaY, ctaW, ctaH, 44);
  const ctaGrad = g.createLinearGradient(cardX, ctaY, cardX + ctaW, ctaY);
  ctaGrad.addColorStop(0, palette.accent);
  ctaGrad.addColorStop(1, palette.glow);
  g.fillStyle = ctaGrad;
  g.shadowColor = hexA(palette.accent, 0.8);
  g.shadowBlur = 40;
  g.fill();
  g.shadowBlur = 0;
  g.fillStyle = "#0a0a0a";
  g.font = "800 30px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText("JOIN THE SESSION", cardX + 50 + ctaW / 2, ctaY + 54);
  g.textAlign = "left";

  // ── Tagline + pillars
  g.fillStyle = hexA(palette.glow, 0.9);
  g.font = "italic 600 26px 'Space Grotesk', sans-serif";
  g.textAlign = "center";
  g.fillText(tagline, W / 2, cardY + cardH - 110);
  g.fillStyle = "rgba(255,255,255,0.45)";
  g.font = "500 18px 'Space Grotesk', sans-serif";
  g.fillText(pillars, W / 2, cardY + cardH - 78);

  // ── Sponsor strip
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.font = "600 16px 'Space Grotesk', sans-serif";
  g.fillText(
    `POWERED BY  ·  ${SPONSORS.join("  ·  ")}`,
    W / 2,
    cardY + cardH - 38,
  );
  g.textAlign = "left";

  return new Promise<Blob>((resolve) =>
    c.toBlob((b) => resolve(b!), "image/png", 0.95),
  );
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
  const url =
    typeof window !== "undefined"
      ? `${window.location.origin}/sessions/${session.id}`
      : `/sessions/${session.id}`;
  const [crafting, setCrafting] = useState(false);

  const handleCalendar = () => {
    const ics = buildIcs({
      uid: session.id,
      title: `${sportEmoji(session.sports?.name)} ${session.title}`,
      description:
        (session.description ?? "") +
        `\n\n${pick(PILLARS)}\n\nJoin: ${url}`,
      location: session.venue_address ?? session.venue_name ?? null,
      start: new Date(session.start_at),
      end: session.end_at ? new Date(session.end_at) : null,
      url,
    });
    downloadIcs(
      `${session.title.replace(/\W+/g, "-").toLowerCase()}.ics`,
      ics,
    );
    toast.success("Added to calendar", {
      description: "Reminder + venue + sport notes included.",
    });
  };

  /* ── HOST: calendar only ── */
  if (isHost) {
    return (
      <motion.button
        whileTap={tap}
        transition={transitions.spring}
        onClick={handleCalendar}
        className="group relative flex w-full items-center justify-between overflow-hidden rounded-2xl border border-[var(--border-active-gold)] bg-gradient-to-br from-card to-card/60 px-5 py-4 text-left shadow-depth-1 transition-[box-shadow] duration-300 hover:glow-gold-sm"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-60"
          style={{
            background:
              "radial-gradient(70% 100% at 100% 0%, color-mix(in oklab, #D4AF37 18%, transparent), transparent 60%)",
          }}
        />
        <div className="flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl bg-gold/12 text-gold">
            <Calendar className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-gold">
              Add to Calendar
            </p>
            <p className="mt-0.5 text-[12px] text-mist">
              Timezone, venue address, reminders included.
            </p>
          </div>
        </div>
        <span className="text-[18px] text-gold/80 transition-transform group-hover:translate-x-0.5">
          →
        </span>
      </motion.button>
    );
  }

  /* ── PLAYER: copy / whatsapp(poster) / calendar ── */
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyMessage(session, url));
      toast.success("Invitation copied", {
        description: "Premium ILWIR invite ready to paste anywhere.",
      });
    } catch {
      toast.error("Couldn't copy — try again");
    }
  };

  const handleWhatsApp = async () => {
    const caption = buildWhatsAppCaption(session, url);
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
        await nav.share({
          files: [file],
          text: caption,
          title: session.title,
        });
        toast.success("Invite shared");
      } else {
        // Fallback: download poster + open WhatsApp with rich caption
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = dlUrl;
        a.download = `ilwir-${session.id}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
        window.open(
          `https://wa.me/?text=${encodeURIComponent(caption)}`,
          "_blank",
          "noopener,noreferrer",
        );
        toast.success("Poster saved", {
          description: "Attach it in WhatsApp with the prepared caption.",
        });
      }
    } catch (e) {
      console.error("[share.poster]", e);
      // Last resort: just open WhatsApp with caption
      window.open(
        `https://wa.me/?text=${encodeURIComponent(caption)}`,
        "_blank",
        "noopener,noreferrer",
      );
      toast.message("Opened WhatsApp", {
        description: "Couldn't render poster — caption ready to send.",
      });
    } finally {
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
                    "radial-gradient(60% 80% at 50% 0%, color-mix(in oklab, var(--emerald-glow) 28%, transparent), transparent 70%)",
                }}
              />
              <motion.div
                className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald/15 text-emerald"
                animate={{
                  boxShadow: [
                    "0 0 0 0 rgba(52,211,153,0.0)",
                    "0 0 28px 4px rgba(52,211,153,0.45)",
                    "0 0 0 0 rgba(52,211,153,0.0)",
                  ],
                }}
                transition={{ duration: 1.6, repeat: Infinity }}
              >
                <Sparkles className="h-6 w-6" />
              </motion.div>
              <p className="mt-4 text-[15px] font-bold tracking-tight text-pearl">
                Crafting your session invite…
              </p>
              <p className="mt-1 text-[11.5px] text-mist">
                Stadium lighting · emerald glow · gold accents
              </p>
              <div className="mx-auto mt-4 h-[3px] w-32 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  className="h-full w-1/3 rounded-full bg-emerald"
                  animate={{ x: ["-100%", "300%"] }}
                  transition={{
                    duration: 1.2,
                    repeat: Infinity,
                    ease: "easeInOut",
                  }}
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
