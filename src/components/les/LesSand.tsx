import { useEffect, useRef, useState } from "react";

/**
 * LES gold desert-sand layer (batch E, Design Prototype Team spec + addendum).
 * Egyptian pyramid-desert mood: fine gold grains drifting left to right with
 * slow sine gusts, 1-in-6 grains twinkle. Canvas 2D only, capped counts,
 * 30fps, DPR<=1.5, pauses when hidden/off-screen, static frame on
 * prefers-reduced-motion / saveData / low memory. Never behind body text.
 */
const GRAIN_COLORS = ["#F0D08A", "#D79C46", "#B8791F"];

export function LesSand({ height = 120 }: { height?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
    if (ric) ric(() => setReady(true));
    else {
      const id = window.setTimeout(() => setReady(true), 400);
      return () => window.clearTimeout(id);
    }
  }, []);
  useEffect(() => {
    if (!ready) return;
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    const lowEnd = !!nav.connection?.saveData || (nav.deviceMemory ?? 8) <= 2;
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    let w = 0, h = 0, raf = 0, last = 0, visible = true;
    const N = innerWidth < 768 ? 28 : 60;
    const P = Array.from({ length: N }, (_, i) => ({
      x: Math.random(), y: Math.random(),
      r: 1 + Math.random() * 1.5,
      v: 6 + Math.random() * 12, // px/s, drift left to right
      a: 0.15 + Math.random() * 0.3,
      s: Math.random() * 6.28,
      col: GRAIN_COLORS[i % GRAIN_COLORS.length],
      twinkle: i % 6 === 0, // ~1 in 6 grains twinkles
    }));
    const size = () => {
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const hexA = (hex: string, a: number) => {
      const n = parseInt(hex.slice(1), 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.min(0.45, Math.max(0.05, a)).toFixed(3)})`;
    };
    const draw = (t: number, move: boolean) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of P) {
        if (move) {
          // wind drift left to right + slow sine gusts
          const gust = 1 + 0.6 * Math.sin(t / 2600 + p.s);
          p.x += ((p.v * gust) / Math.max(1, w)) * 0.033;
          p.y += Math.sin(t / 1800 + p.s) * 0.0004;
          if (p.x > 1) { p.x = 0; p.y = Math.random(); }
          if (p.y < 0) p.y = 1; else if (p.y > 1) p.y = 0;
        }
        const alpha = p.twinkle && move ? p.a * (0.55 + 0.45 * Math.sin(t / 420 + p.s * 3)) : p.a;
        ctx.fillStyle = hexA(p.col, alpha);
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r, 0, 6.283);
        ctx.fill();
      }
    };
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (document.hidden || !visible || t - last < 33) return; // 30fps cap
      last = t; draw(t, true);
    };
    size(); draw(0, false);
    if (!reduce && !lowEnd) raf = requestAnimationFrame(loop);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; });
    io.observe(c);
    const ro = new ResizeObserver(() => { size(); draw(0, false); });
    ro.observe(c);
    return () => { cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); };
  }, [ready]);
  return <canvas ref={ref} aria-hidden="true" className="les-sand" style={{ height }} />;
}

/** Dune shimmer: two soft SVG ridges + quiet pyramid trio, warm horizon haze. */
export function LesDunes() {
  return (
    <div className="les-dunes" aria-hidden="true">
      <div className="les-dune-haze" />
      <svg className="les-dune-svg" viewBox="0 0 1200 280" preserveAspectRatio="xMidYMax slice" focusable="false">
        <g className="les-dune-drift">
          <path d="M-100 220 Q 200 150 500 205 T 1100 195 T 1700 210 V 280 H -100 Z" fill="rgba(215,156,70,.10)" />
        </g>
        <path d="M-100 250 Q 300 190 650 240 T 1300 235 V 280 H -100 Z" fill="rgba(215,156,70,.16)" />
        <g fill="rgba(215,156,70,.10)">
          <path d="M960 210 L1020 130 L1080 210 Z" />
          <path d="M1040 210 L1085 155 L1130 210 Z" />
          <path d="M900 210 L940 165 L980 210 Z" />
        </g>
      </svg>
    </div>
  );
}

/** One 600ms burst of 18 grains from a button toward the cart icon. */
let burstRunning = false;
export function lesSandBurst(fromEl: Element | null) {
  if (burstRunning || !fromEl) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const cart = document.querySelector(".les-carticon");
  if (!cart) return;
  burstRunning = true;
  const from = fromEl.getBoundingClientRect();
  const to = cart.getBoundingClientRect();
  const c = document.createElement("canvas");
  c.className = "les-sandburst";
  c.setAttribute("aria-hidden", "true");
  const dpr = Math.min(devicePixelRatio || 1, 1.5);
  c.width = innerWidth * dpr; c.height = innerHeight * dpr;
  document.body.appendChild(c);
  const ctx = c.getContext("2d");
  if (!ctx) { c.remove(); burstRunning = false; return; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const x0 = from.left + from.width / 2, y0 = from.top + from.height / 2;
  const x1 = to.left + to.width / 2, y1 = to.top + to.height / 2;
  const P = Array.from({ length: 18 }, (_, i) => ({
    d: (i / 18) * 0.35, // stagger
    ox: (Math.random() - 0.5) * 60,
    oy: (Math.random() - 0.5) * 60,
    col: GRAIN_COLORS[i % 3],
    r: 1 + Math.random() * 1.5,
  }));
  const start = performance.now();
  const DUR = 600;
  const step = (t: number) => {
    const k = (t - start) / DUR;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (k >= 1.2) { c.remove(); burstRunning = false; return; }
    for (const p of P) {
      const u = Math.min(1, Math.max(0, (k - p.d) / (1 - p.d)));
      // curved path (quadratic bezier, control point pulled up)
      const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 90;
      const x = (1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * cx + u * u * x1 + p.ox * (1 - u);
      const y = (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * cy + u * u * y1 + p.oy * (1 - u);
      ctx.globalAlpha = 0.45 * (1 - u);
      ctx.fillStyle = p.col;
      ctx.beginPath(); ctx.arc(x, y, p.r, 0, 6.283); ctx.fill();
    }
    ctx.globalAlpha = 1;
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
