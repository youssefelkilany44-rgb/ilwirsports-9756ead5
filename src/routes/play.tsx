import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import {
  ShoppingBag,
  Calendar,
  MessageCircle,
  Camera,
  Youtube,
  Facebook,
  ChevronRight,
  Check,
  MoonStar,
  Flag,
  Zap,
  Sparkles,
  Handshake,
  type LucideIcon,
} from "lucide-react";
import {
  detectPlatform,
  isStandalone,
  getCachedInstallPrompt,
  clearCachedInstallPrompt,
} from "@/hooks/use-pwa-install";
import { PlaySessionsSection } from "@/components/play/PlaySessionsSection";
import { PlaySponsorSection } from "@/components/play/PlaySponsorSection";

import { getPlayPageStats, getPlayPageConfig } from "@/lib/play-page.functions";
import { useMarqueeFps } from "@/hooks/use-marquee-fps";
import { getPublishedBranding } from "@/lib/public-branding.functions";
import { FALLBACK_PUBLIC_BRANDING, socialForRoute } from "@/lib/public-branding";

// ---- /play action grid: icon key → lucide component -----------------------
type PlayLink = {
  id: string;
  label: string;
  subtitle: string;
  href: string;
  external: boolean;
  enabled: boolean;
  icon_key: string;
  stripe_color: string;
  order: number;
};

const TIKTOK_SVG_KEY = "tiktok";

const ICON_MAP: Record<string, (props: { size?: number; color?: string }) => React.ReactElement> = {
  "shopping-bag": (p) => <ShoppingBag size={p.size ?? 22} color={p.color} />,
  calendar: (p) => <Calendar size={p.size ?? 22} color={p.color} />,
  "message-circle": (p) => <MessageCircle size={p.size ?? 22} color={p.color} />,
  camera: (p) => <Camera size={p.size ?? 22} color={p.color} />,
  youtube: (p) => <Youtube size={p.size ?? 22} color={p.color} />,
  facebook: (p) => <Facebook size={p.size ?? 22} color={p.color} />,
  [TIKTOK_SVG_KEY]: () => (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="white" aria-hidden>
      <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-2.88 2.5 2.89 2.89 0 01-2.89-2.89 2.89 2.89 0 012.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 00-.79-.05 6.34 6.34 0 00-6.34 6.34 6.34 6.34 0 006.34 6.34 6.34 6.34 0 006.33-6.34V8.69a8.18 8.18 0 004.79 1.52V6.77a4.85 4.85 0 01-1.02-.08z" />
    </svg>
  ),
};

export const PLAY_LINK_ICON_KEYS = Object.keys(ICON_MAP);

export const DEFAULT_PLAY_LINKS: PlayLink[] = [
  {
    id: "card-shop",
    label: "SHOP THE KIT",
    subtitle: "Members only",
    href: "/store",
    external: false,
    enabled: true,
    icon_key: "shopping-bag",
    stripe_color: "var(--accent)",
    order: 1,
  },
  {
    id: "card-sessions",
    label: "FIND A SESSION",
    subtitle: "Near you in KL",
    href: "/sessions",
    external: false,
    enabled: true,
    icon_key: "calendar",
    stripe_color: "var(--primary)",
    order: 2,
  },
  {
    id: "card-whatsapp",
    label: "WHATSAPP",
    subtitle: "Join the group",
    href: "https://chat.whatsapp.com/IL1j66IBFOi6Sxp8GW3tf3",
    external: true,
    enabled: true,
    icon_key: "message-circle",
    stripe_color: "#25D366",
    order: 3,
  },
  {
    id: "card-instagram",
    label: "INSTAGRAM",
    subtitle: "@ilwirsports.app",
    href: "https://www.instagram.com/ilwirsports.app?igsh=YTY0MDE3am1xdWZo",
    external: true,
    enabled: true,
    icon_key: "camera",
    stripe_color: "linear-gradient(90deg, #833ab4, #fd1d1d, #fcb045)",
    order: 4,
  },
  {
    id: "card-youtube",
    label: "YOUTUBE",
    subtitle: "Watch & subscribe",
    href: "https://youtube.com/@ilwirsports",
    external: true,
    enabled: true,
    icon_key: "youtube",
    stripe_color: "#FF0000",
    order: 5,
  },
  {
    id: "card-facebook",
    label: "FACEBOOK",
    subtitle: "Follow our page",
    href: "https://facebook.com/ilwirsports",
    external: true,
    enabled: true,
    icon_key: "facebook",
    stripe_color: "#1877F2",
    order: 6,
  },
  {
    id: "card-tiktok",
    label: "TIKTOK",
    subtitle: "@ilwirsports",
    href: "https://tiktok.com/@ilwirsports",
    external: true,
    enabled: true,
    icon_key: TIKTOK_SVG_KEY,
    stripe_color: "linear-gradient(90deg, #010101 0%, #69C9D0 50%, #EE1D52 100%)",
    order: 7,
  },
];

export function normalizePlayLinks(raw: unknown): PlayLink[] {
  if (!Array.isArray(raw)) return DEFAULT_PLAY_LINKS;
  const cleaned: PlayLink[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const id = typeof o.id === "string" && o.id ? o.id : null;
    const href = typeof o.href === "string" && o.href ? o.href : null;
    const label = typeof o.label === "string" && o.label ? o.label : null;
    if (!id || !href || !label) continue;
    cleaned.push({
      id,
      label,
      subtitle: typeof o.subtitle === "string" ? o.subtitle : "",
      href,
      external: !!o.external,
      enabled: o.enabled !== false,
      icon_key: typeof o.icon_key === "string" && ICON_MAP[o.icon_key] ? o.icon_key : "calendar",
      stripe_color: typeof o.stripe_color === "string" ? o.stripe_color : "var(--primary)",
      order: typeof o.order === "number" ? o.order : 99,
    });
  }
  return cleaned.length > 0 ? cleaned : DEFAULT_PLAY_LINKS;
}

export const Route = createFileRoute("/play")({
  loader: () => getPublishedBranding().catch(() => FALLBACK_PUBLIC_BRANDING),
  head: ({ loaderData }) => ({
    meta: [
      { title: "ILWIR SPORTS — Faith-First Sports App Malaysia" },
      {
        name: "description",
        content:
          "Join Muslim athletes on ILWIR SPORTS — Malaysia's prayer-aware sports community. Find futsal, badminton & padel sessions in KL. Free to join.",
      },
      {
        name: "keywords",
        content:
          "sports app malaysia, futsal malaysia, badminton malaysia, padel malaysia, muslim sports, islamic sports community, sports near me KL, prayer aware sports",
      },
      { name: "robots", content: "index, follow" },
      { name: "author", content: "ILWIR SPORTS — KILANY (M) SDN BHD" },
      { property: "og:title", content: "ILWIR SPORTS — Faith-First Sports App Malaysia" },
      {
        property: "og:description",
        content:
          "Malaysia's prayer-aware sports community. Find futsal, badminton & padel. Free to join.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://ilwirsports.app/play" },
      {
        property: "og:image",
        content: socialForRoute(loaderData ?? FALLBACK_PUBLIC_BRANDING, "play").url,
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:image", content: socialForRoute(loaderData ?? FALLBACK_PUBLIC_BRANDING, "play").url },
      { name: "twitter:title", content: "ILWIR SPORTS — Faith-First Sports App Malaysia" },
      {
        name: "twitter:description",
        content: "Malaysia's prayer-aware sports community. Free to join.",
      },
    ],
    links: [{ rel: "canonical", href: "https://ilwirsports.app/play" }],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "MobileApplication",
          name: "ILWIR SPORTS",
          description:
            "Malaysia's premium faith-first sports community app. Find futsal, badminton, padel and more. Prayer-aware scheduling, clubs, tournaments.",
          url: "https://ilwirsports.app/play",
          applicationCategory: "SportsApplication",
          operatingSystem: "iOS, Android, Web",
          offers: { "@type": "Offer", price: "0", priceCurrency: "MYR" },
          author: {
            "@type": "Organization",
            name: "KILANY (M) SDN BHD",
            url: "https://ilwirsports.app",
          },
          featureList: [
            "Find sports sessions near you",
            "Host your own games",
            "Prayer-aware scheduling",
            "Clubs and tournaments",
            "Community chat",
            "Sports shop",
          ],
        }),
      },
      {
        type: "application/ld+json",
        children: JSON.stringify({
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: [
            {
              "@type": "Question",
              name: "What is ILWIR SPORTS?",
              acceptedAnswer: {
                "@type": "Answer",
                text: "ILWIR SPORTS is Malaysia's premium faith-first sports community app. Find futsal, badminton, padel and pickleball sessions near you in Kuala Lumpur. Prayer-aware scheduling, real community, no ego.",
              },
            },
            {
              "@type": "Question",
              name: "How do I download ILWIR SPORTS?",
              acceptedAnswer: {
                "@type": "Answer",
                text: "ILWIR SPORTS is a free Progressive Web App. Visit ilwirsports.app/play on your phone and tap Install — no app store needed. Works on iPhone and Android.",
              },
            },
            {
              "@type": "Question",
              name: "Is ILWIR SPORTS only for Muslims?",
              acceptedAnswer: {
                "@type": "Answer",
                text: "No — everyone is welcome. Sessions are prayer-aware by default, but all players of any background can join any session.",
              },
            },
            {
              "@type": "Question",
              name: "Which sports are available on ILWIR?",
              acceptedAnswer: {
                "@type": "Answer",
                text: "Futsal, football, badminton, padel, pickleball, basketball, volleyball, running and more.",
              },
            },
          ],
        }),
      },
    ],
  }),
  component: PlayPage,
});

type PillarTone = "gold" | "emerald";
type PillarItem = { label: string; Icon: LucideIcon };

/**
 * The five pillars are the brand's public statement. They used to be colour
 * emoji (mosque, crown, bolt, gem, handshake), which render as Apple / Noto /
 * Segoe art and ignore the gold-emerald palette — on the one page a
 * first-time visitor sees first. Vector icons keep the meaning and the tint.
 */
const PILLAR_ITEMS: PillarItem[] = [
  { label: "IMAN", Icon: MoonStar },
  { label: "LEADERSHIP", Icon: Flag },
  { label: "WORKRATE", Icon: Zap },
  { label: "IKHLAS", Icon: Sparkles },
  { label: "RESPECT", Icon: Handshake },
];

const PILLAR_TONES: Record<PillarTone, { border: string; text: string; bg: string; glow: string }> =
  {
    gold: {
      border: "rgba(212,175,55,0.45)",
      text: "rgba(245,210,122,0.95)",
      bg: "linear-gradient(135deg, rgba(212,175,55,0.14), rgba(212,175,55,0.04))",
      glow: "0 0 18px rgba(212,175,55,0.25), inset 0 1px 0 rgba(255,255,255,0.08)",
    },
    emerald: {
      border: "rgba(16,185,129,0.45)",
      text: "rgba(122,240,193,0.95)",
      bg: "linear-gradient(135deg, rgba(16,185,129,0.16), rgba(16,185,129,0.04))",
      glow: "0 0 18px rgba(16,185,129,0.28), inset 0 1px 0 rgba(255,255,255,0.08)",
    },
  };

function PillarPill({ item, tone }: { item: PillarItem; tone: PillarTone }) {
  const t = PILLAR_TONES[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        whiteSpace: "nowrap",
        borderRadius: 999,
        border: `1px solid ${t.border}`,
        padding: "6px 14px 6px 8px",
        fontFamily: '"Space Grotesk", sans-serif',
        fontSize: "0.62rem",
        fontWeight: 700,
        letterSpacing: "0.22em",
        textTransform: "uppercase",
        color: t.text,
        background: t.bg,
        boxShadow: t.glow,
        backdropFilter: "blur(4px)",
      }}
    >
      <item.Icon aria-hidden className="play-pillar-icon" size={18} strokeWidth={2.2} />
      {item.label}
    </span>
  );
}

const CARD_BASE: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  justifyContent: "space-between",
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 16,
  padding: "18px 16px",
  minHeight: 120,
  textDecoration: "none",
  position: "relative",
  overflow: "hidden",
  transition: "all 0.2s ease",
};

const CARD_TITLE: React.CSSProperties = {
  fontFamily: '"Space Grotesk", sans-serif',
  fontSize: "0.82rem",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.12em",
  color: "var(--foreground)",
  marginTop: 10,
};

const CARD_SUB: React.CSSProperties = {
  fontFamily: '"DM Sans", sans-serif',
  fontSize: "0.68rem",
  color: "var(--muted-foreground)",
  marginTop: 2,
};

function Stripe({ background }: { background: string }) {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 3,
        borderTopLeftRadius: 16,
        borderTopRightRadius: 16,
        background,
      }}
    />
  );
}

type ActionCardProps = {
  id: string;
  href: string;
  external?: boolean;
  stripeBackground: string;
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  chevronColor: string;
};

function ActionCard({
  id,
  href,
  external,
  stripeBackground,
  icon,
  title,
  subtitle,
  chevronColor,
}: ActionCardProps) {
  return (
    <a
      id={id}
      href={href}
      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      style={CARD_BASE}
      className="play-card"
    >
      <Stripe background={stripeBackground} />
      <div>
        {icon}
        <div style={CARD_TITLE}>{title}</div>
        <div style={CARD_SUB}>{subtitle}</div>
      </div>
      <ChevronRight size={16} color={chevronColor} style={{ alignSelf: "flex-end" }} />
    </a>
  );
}

function PlayPage() {
  const [showIosModal, setShowIosModal] = useState(false);
  useMarqueeFps("play-pillars", { enabled: import.meta.env.DEV });
  const fetchStats = useServerFn(getPlayPageStats);
  const stats = useQuery({
    queryKey: ["play-stats"],
    // Wrap so any unexpected throw resolves to null instead of bubbling
    // to React's error boundary and blanking /play.
    queryFn: async () => {
      try {
        return await fetchStats();
      } catch (e) {
        console.warn("[play-stats] fetch failed, falling back to null", e);
        return null;
      }
    },
    staleTime: 60_000,
    // Silent retry: 2 background retries with exponential backoff,
    // no error surfaced to the user.
    retry: 2,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    refetchOnWindowFocus: false,
  });

  // Load admin-editable /play config (google adsense slot + play links).
  const fetchConfig = useServerFn(getPlayPageConfig);
  const configQ = useQuery({
    queryKey: ["play-page-config"],
    queryFn: async () => {
      try {
        return await fetchConfig();
      } catch {
        return {} as Record<string, unknown>;
      }
    },
    staleTime: 60_000,
    retry: 1,
  });
  const cfg = (configQ.data ?? {}) as Record<string, unknown>;

  const links = useMemo(
    () =>
      normalizePlayLinks(cfg.play_links)
        .filter((l) => l.enabled)
        .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
    [cfg.play_links],
  );
  const gridLinks = links.filter((l) => l.icon_key !== TIKTOK_SVG_KEY);
  const wideLinks = links.filter((l) => l.icon_key === TIKTOK_SVG_KEY);

  // Install celebration: fires on the REAL completion of the real action.
  const [celebrate, setCelebrate] = useState(false);
  const triggerCelebrate = () => {
    setCelebrate(false);
    // next tick so the animation restarts if fired twice
    window.requestAnimationFrame(() => setCelebrate(true));
    window.setTimeout(() => setCelebrate(false), 1800);
  };

  // Install state machine — deterministic on SSR and first client render.
  // SSR default renders neutral "Install App — Free" then the effect below
  // hydrates the real platform, standalone status, and beforeinstallprompt.
  type InstallStatus = "idle" | "prompting" | "installing" | "installed";
  const [installState, setInstallState] = useState<{
    standalone: boolean;
    platform: "ios" | "android" | "desktop" | "other";
    hasBip: boolean;
    status: InstallStatus;
  }>({ standalone: false, platform: "other", hasBip: false, status: "idle" });

  useEffect(() => {
    const platform = detectPlatform() as "ios" | "android" | "desktop" | "other";
    const standalone = isStandalone();
    setInstallState((s) => ({
      ...s,
      standalone,
      platform,
      hasBip: !!getCachedInstallPrompt(),
      status: standalone ? "installed" : s.status,
    }));
    const onBip = () => setInstallState((s) => ({ ...s, hasBip: true }));
    const onInstalled = () => {
      setInstallState((s) => ({ ...s, standalone: true, hasBip: false, status: "installed" }));
      triggerCelebrate();
    };
    const mq = window.matchMedia?.("(display-mode: standalone)");
    const onDisplay = () => {
      if (mq?.matches) setInstallState((s) => ({ ...s, standalone: true, status: "installed" }));
    };
    window.addEventListener("ilwir:bip-ready", onBip);
    window.addEventListener("ilwir:installed", onInstalled);
    window.addEventListener("appinstalled", onInstalled);
    mq?.addEventListener?.("change", onDisplay);
    return () => {
      window.removeEventListener("ilwir:bip-ready", onBip);
      window.removeEventListener("ilwir:installed", onInstalled);
      window.removeEventListener("appinstalled", onInstalled);
      mq?.removeEventListener?.("change", onDisplay);
    };
  }, []);

  const { standalone, platform, hasBip, status } = installState;
  const busy = status === "prompting" || status === "installing";

  // Honest label per real state.
  let installLabel = "📲 Install App — Free";
  if (status === "prompting") installLabel = "Waiting for confirmation…";
  else if (status === "installing") installLabel = "Downloading ILWIR SPORTS…";
  else if (standalone) installLabel = "✓ App Installed — Open ILWIR";
  else if (platform === "ios") installLabel = "📲 Add ILWIR to Home Screen";
  else if (platform === "android")
    installLabel = hasBip ? "📲 Install ILWIR SPORTS" : "📲 Open in Chrome to Install";
  else if (platform === "desktop")
    installLabel = hasBip ? "💻 Install ILWIR SPORTS" : "💻 Open on Your Phone to Install";

  const installOnClick: () => void = () => {
    if (busy) return;
    if (standalone) {
      window.location.href = "/";
      return;
    }
    if (platform === "ios") {
      setShowIosModal(true);
      return;
    }
    const bip = getCachedInstallPrompt();
    if (bip) {
      setInstallState((s) => ({ ...s, status: "prompting" }));
      (async () => {
        try {
          await bip.prompt();
          const choice = await bip.userChoice;
          if (choice?.outcome === "accepted") {
            setInstallState((s) => ({ ...s, status: "installing" }));
            // appinstalled listener will flip to "installed" + celebrate.
          } else {
            setInstallState((s) => ({ ...s, status: "idle" }));
          }
        } catch {
          setInstallState((s) => ({ ...s, status: "idle" }));
        } finally {
          clearCachedInstallPrompt();
          setInstallState((s) => ({ ...s, hasBip: false }));
        }
      })();
      return;
    }
    // No prompt available (desktop-no-bip, other) — guide honestly, don't fake install.
    if (platform === "desktop") {
      window.open("https://ilwirsports.app/play", "_blank");
    } else {
      window.location.href = "/";
    }
  };

  return (
    <div
      style={{
        background: "var(--background)",
        color: "var(--foreground)",
        minHeight: "100vh",
        maxWidth: 480,
        margin: "0 auto",
        fontFamily: '"DM Sans", sans-serif',
      }}
    >
      <style>{`
        @keyframes ilwir-play-shimmer { from { left: -60%; } to { left: 130%; } }
        @keyframes ilwir-celebrate-pop { 0% { transform: scale(0.7); opacity: 0; } 60% { transform: scale(1.08); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes ilwir-celebrate-check { 0% { transform: scale(0); } 55% { transform: scale(1.25); } 100% { transform: scale(1); } }
        .play-celebrate { animation: ilwir-celebrate-pop 420ms cubic-bezier(.22,1,.36,1); }
        .play-celebrate-check { animation: ilwir-celebrate-check 520ms cubic-bezier(.22,1,.36,1); }
        @media (prefers-reduced-motion: reduce) {
          .play-celebrate, .play-celebrate-check { animation: none !important; }
        }
        .play-shimmer::before {
          content: "";
          position: absolute;
          top: 0; bottom: 0;
          width: 50%;
          left: -60%;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.12), transparent);
          animation: ilwir-play-shimmer 3s ease-in-out infinite;
          pointer-events: none;
        }
        .play-card:hover, .play-card:focus-visible {
          transform: translateY(-2px);
          box-shadow: 0 8px 30px rgba(0,0,0,0.35);
          border-color: rgba(255,255,255,0.18) !important;
        }
        .play-pillars::-webkit-scrollbar { display: none; }
        .play-pillars { scrollbar-width: none; -webkit-overflow-scrolling: touch; }
        .play-faq summary { list-style: none; }
        .play-faq summary::-webkit-details-marker { display: none; }
        .play-faq .faq-icon::before { content: "+"; }
        .play-faq details[open] .faq-icon::before { content: "−"; }
      `}</style>

      {/* SECTION 1 — WORDMARK */}
      <header
        style={{
          paddingTop: "calc(28px + env(safe-area-inset-top))",
          padding: "calc(28px + env(safe-area-inset-top)) 24px 20px",
          textAlign: "center",
        }}
      >
        <h1
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "clamp(1.8rem, 8vw, 2.8rem)",
            fontWeight: 800,
            color: "var(--accent)",
            letterSpacing: "0.22em",
            textTransform: "uppercase",
            margin: 0,
          }}
        >
          ILWIR SPORTS
        </h1>
        <span
          style={{
            display: "block",
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "0.6rem",
            color: "var(--primary)",
            letterSpacing: "0.35em",
            textTransform: "uppercase",
            marginTop: 6,
          }}
        >
          NO EGO. JUST ILWIR.
        </span>
        <hr
          style={{
            height: 1,
            background: "var(--accent)",
            opacity: 0.25,
            marginTop: 20,
            border: "none",
          }}
        />
      </header>

      {/* SECTION 1.5 - THE GAMES. Reels and captions all land here; the games come before the brochure. */}
      <PlaySessionsSection />

      {/* SECTION 2 — HERO */}
      <section
        style={{
          minHeight: 200,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          padding: "40px 24px",
          background: "linear-gradient(135deg, #000 0%, #031a0a 50%, #000 100%)",
          position: "relative",
        }}
      >
        <div
          aria-hidden
          style={{
            position: "absolute",
            width: 300,
            height: 300,
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
            background: "radial-gradient(circle, rgba(16,185,129,0.12) 0%, transparent 70%)",
            pointerEvents: "none",
            zIndex: 0,
          }}
        />
        <div style={{ position: "relative", zIndex: 1 }}>
          <span
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontSize: "clamp(1.8rem, 8vw, 3rem)",
              fontWeight: 300,
              color: "var(--foreground)",
              display: "block",
              lineHeight: 1.1,
            }}
          >
            BUILT ON
          </span>
          <div
            aria-hidden
            style={{
              width: 60,
              height: 1,
              background: "var(--accent)",
              opacity: 0.5,
              margin: "8px auto",
            }}
          />
          <span
            style={{
              fontFamily: '"Space Grotesk", sans-serif',
              fontSize: "clamp(3.5rem, 16vw, 6rem)",
              fontWeight: 900,
              color: "var(--accent)",
              display: "block",
              lineHeight: 0.85,
              marginTop: 4,
              textShadow: "0 0 80px rgba(212,175,55,0.4), 0 0 20px rgba(212,175,55,0.2)",
            }}
          >
            IMAN.
          </span>
          <span
            style={{
              display: "block",
              fontSize: "0.7rem",
              color: "var(--muted-foreground)",
              letterSpacing: "0.15em",
              textTransform: "uppercase",
              marginTop: 20,
            }}
          >
            Kuala Lumpur · Est. 2026 · Muhammad FC
          </span>
        </div>
      </section>

      {/* SECTION 3 — PILLARS (dual marquee) */}
      <div
        className="play-pillars"
        style={{
          padding: "14px 0",
          background: "linear-gradient(180deg, rgba(0,0,0,0.65), rgba(0,0,0,0.4))",
          borderTop: "1px solid rgba(255,255,255,0.05)",
          borderBottom: "1px solid rgba(255,255,255,0.05)",
          overflow: "hidden",
          maskImage: "linear-gradient(to right, transparent, #000 10%, #000 90%, transparent)",
          WebkitMaskImage:
            "linear-gradient(to right, transparent, #000 10%, #000 90%, transparent)",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
        aria-label="ILWIR values"
      >
        {(
          [
            { dir: "left", tone: "gold" },
            { dir: "right", tone: "emerald" },
          ] as const
        ).map((row) => (
          <div key={row.dir} style={{ overflow: "hidden", width: "100%" }}>
            <div
              className={`play-pillars-track play-pillars-${row.dir}`}
              style={{
                display: "flex",
                gap: 10,
                width: "max-content",
              }}
            >
              {[0, 1].map((dup) => (
                <div
                  key={dup}
                  aria-hidden={dup === 1}
                  style={{ display: "flex", gap: 10, paddingLeft: 10 }}
                >
                  {PILLAR_ITEMS.map((p) => (
                    <PillarPill key={`${row.dir}-${dup}-${p.label}`} item={p} tone={row.tone} />
                  ))}
                </div>
              ))}
            </div>
          </div>
        ))}
        <style>{`
          @keyframes play-pillars-marquee-left {
            from { transform: translate3d(0, 0, 0); }
            to   { transform: translate3d(-50%, 0, 0); }
          }
          @keyframes play-pillars-marquee-right {
            from { transform: translate3d(-50%, 0, 0); }
            to   { transform: translate3d(0, 0, 0); }
          }
          .play-pillars-track {
            will-change: transform;
            backface-visibility: hidden;
            transform: translateZ(0);
          }
          .play-pillars-left  { animation: play-pillars-marquee-left  28s linear infinite; }
          .play-pillars-right { animation: play-pillars-marquee-right 32s linear infinite; }
          .play-pillars:hover .play-pillars-track,
          .play-pillars:focus-within .play-pillars-track {
            animation-play-state: paused;
          }
          .play-pillar-icon {
            /* Vector icon, not emoji art: one soft shadow for depth, no white
               inner highlight (that trick only exists to fake emoji bevel). */
            filter: drop-shadow(0 2px 3px rgba(0,0,0,0.45));
            flex-shrink: 0;
          }
          @media (max-width: 640px) {
            .play-pillars-left  { animation-duration: 22s; }
            .play-pillars-right { animation-duration: 26s; }
          }
          @media (prefers-reduced-motion: reduce) {
            .play-pillars-track {
              animation: none !important;
              transform: translate3d(0, 0, 0) !important;
            }
          }
        `}</style>
      </div>

      {/* SECTION 4 — INSTALL + STATS */}
      <section
        style={{
          padding: "28px 24px",
          background: "color-mix(in srgb, var(--primary) 6%, transparent)",
        }}
      >
        <button
          id="play-install-btn"
          type="button"
          onClick={installOnClick}
          disabled={busy}
          aria-busy={busy}
          aria-live="polite"
          className="play-shimmer"
          style={{
            width: "100%",
            height: 56,
            borderRadius: 28,
            background: standalone
              ? "color-mix(in srgb, var(--primary) 70%, #000)"
              : "var(--primary)",
            color: "#000",
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "0.95rem",
            fontWeight: 700,
            letterSpacing: "0.1em",
            textTransform: "uppercase",
            border: "none",
            cursor: busy ? "wait" : "pointer",
            opacity: busy ? 0.85 : 1,
            boxShadow: "0 0 30px rgba(16,185,129,0.35), 0 4px 20px rgba(0,0,0,0.3)",
            overflow: "hidden",
            position: "relative",
          }}
        >
          {celebrate ? (
            <span
              data-testid="play-install-celebration"
              className="play-celebrate"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 10,
              }}
              aria-live="polite"
            >
              <span
                className="play-celebrate-check"
                style={{
                  display: "inline-grid",
                  placeItems: "center",
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: "#000",
                  color: "var(--primary)",
                }}
              >
                <Check size={16} strokeWidth={3} />
              </span>
              Installed — welcome to ILWIR
            </span>
          ) : (
            installLabel
          )}
        </button>
        <p
          style={{
            fontFamily: '"DM Sans", sans-serif',
            fontSize: "0.72rem",
            color: "var(--muted-foreground)",
            textAlign: "center",
            marginTop: 10,
          }}
        >
          Works on iPhone &amp; Android — no app store needed
        </p>

        <div
          style={{
            display: "flex",
            gap: 8,
            justifyContent: "center",
            flexWrap: "wrap",
            marginTop: 20,
            minHeight: 28,
          }}
          data-testid="play-stats"
          data-stats-state={
            stats.isLoading
              ? stats.failureCount > 0
                ? "retrying"
                : "loading"
              : stats.data
                ? stats.data.state === "error"
                  ? "unavailable"
                  : stats.data.state === "stale"
                    ? "stale"
                    : "ready"
                : "unavailable"
          }
        >
          {stats.isLoading ? (
            <>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  style={{
                    width: 80,
                    height: 28,
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.08)",
                  }}
                />
              ))}
              {stats.failureCount > 0 ? (
                <span
                  style={{
                    width: "100%",
                    textAlign: "center",
                    fontSize: "0.62rem",
                    color: "var(--muted-foreground)",
                    letterSpacing: "0.15em",
                    textTransform: "uppercase",
                    marginTop: 6,
                  }}
                >
                  Retrying… ({stats.failureCount})
                </span>
              ) : null}
            </>
          ) : stats.data ? (
            <>
              {[
                // 021 FR-004/FR-043: only a confirmed count is shown; a failed or
                // stale read says so instead of printing a confident number, and no
                // city is claimed when the source does not provide one.
                stats.data.state === "ok" && stats.data.sessionCount != null
                  ? `${stats.data.sessionCount} Open sessions`
                  : null,
                (stats.data.validatedState === "ok" || stats.data.validatedState === "zero")
                    && stats.data.validatedCount != null
                  ? `${stats.data.validatedCount} Verified sessions`
                  : null,
                stats.data.validatedState === "stale" ? "Verified count updating" : null,
                stats.data.state === "zero" ? "No open sessions right now" : null,
                stats.data.state === "stale" ? "Updated a moment ago" : null,
                stats.data.state === "error" ? "Session count unavailable" : null,
              ]
                .filter((v): v is string => Boolean(v))
                .map((label) => (
                  <span
                    key={label}
                    style={{
                      border: "1px solid var(--primary)",
                      color: "var(--primary)",
                      fontSize: "0.68rem",
                      fontWeight: 600,
                      padding: "5px 12px",
                      borderRadius: 999,
                    }}
                  >
                    {label}
                  </span>
                ))}
            </>
          ) : null}
        </div>
      </section>

      {/* SECTION 5 — ACTION GRID (admin-editable via play_page_config.play_links) */}
      <section style={{ padding: 24 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          {gridLinks.map((l) => {
            const IconFn = ICON_MAP[l.icon_key] ?? ICON_MAP.calendar;
            return (
              <ActionCard
                key={l.id}
                id={l.id}
                href={l.href}
                external={l.external}
                stripeBackground={l.stripe_color}
                icon={
                  <IconFn
                    size={22}
                    color={l.stripe_color.startsWith("linear-gradient") ? "white" : l.stripe_color}
                  />
                }
                title={l.label}
                subtitle={l.subtitle}
                chevronColor={
                  l.stripe_color.startsWith("linear-gradient") ? "white" : l.stripe_color
                }
              />
            );
          })}
        </div>

        {wideLinks.map((l) => (
          <a
            key={l.id}
            id={l.id}
            href={l.href}
            target={l.external ? "_blank" : undefined}
            rel={l.external ? "noopener noreferrer" : undefined}
            className="play-card"
            style={{
              display: "flex",
              flexDirection: "row",
              alignItems: "center",
              gap: 16,
              padding: "14px 18px",
              background: "rgba(255,255,255,0.04)",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 16,
              textDecoration: "none",
              marginTop: 12,
              position: "relative",
              overflow: "hidden",
              transition: "all 0.2s ease",
            }}
          >
            <Stripe background={l.stripe_color} />
            {ICON_MAP[l.icon_key]?.({ size: 28, color: "white" })}
            <div>
              <div
                style={{
                  fontFamily: '"Space Grotesk", sans-serif',
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: "0.12em",
                  color: "var(--foreground)",
                }}
              >
                {l.label}
              </div>
              <div style={CARD_SUB}>{l.subtitle}</div>
            </div>
            <ChevronRight size={16} color="white" style={{ marginLeft: "auto" }} />
          </a>
        ))}
      </section>

      {/* SECTION 6 — FAQ */}
      <section className="play-faq" style={{ padding: "28px 24px 8px" }}>
        <div
          style={{
            fontFamily: '"Space Grotesk", sans-serif',
            fontSize: "0.65rem",
            textTransform: "uppercase",
            letterSpacing: "0.28em",
            color: "var(--muted-foreground)",
            textAlign: "center",
            marginBottom: 16,
          }}
        >
          GOT QUESTIONS?
        </div>
        {[
          {
            q: "What is ILWIR SPORTS?",
            a: "Malaysia's premier faith-first sports community. Find futsal, badminton, padel and more. Prayer times respected by default. Built for Muslim athletes and everyone who plays with them.",
          },
          {
            q: "How do I download the app?",
            a: "Tap the Install button above. ILWIR is a free Progressive Web App — no app store, no waiting. Works instantly on iPhone and Android.",
          },
          {
            q: "Is it only for Muslims?",
            a: "Everyone is welcome. Sessions are prayer-aware by default, but any player of any background can join. No ego, just sport.",
          },
          {
            q: "How much does it cost?",
            a: "Free to join. Hosts set a small session fee to split court rental between players. The app itself is always free.",
          },
        ].map((item) => (
          <details
            key={item.q}
            style={{
              borderBottom: "1px solid rgba(255,255,255,0.06)",
              padding: "14px 0",
            }}
          >
            <summary
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                cursor: "pointer",
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: "0.88rem",
                fontWeight: 600,
                color: "var(--foreground)",
              }}
            >
              <span>{item.q}</span>
              <span
                className="faq-icon"
                style={{
                  color: "var(--primary)",
                  fontSize: "1.1rem",
                  fontWeight: 300,
                }}
              />
            </summary>
            <div
              style={{
                fontFamily: '"DM Sans", sans-serif',
                fontSize: "0.82rem",
                color: "var(--muted-foreground)",
                lineHeight: 1.6,
                paddingTop: 10,
              }}
            >
              {item.a}
            </div>
          </details>
        ))}
      </section>

      {/* SECTION 7 — SPONSORS + SELECTED PUBLISHER BANNERS (shared placement) */}
      <PlaySponsorSection />

      {/* SECTION 8 — FOOTER */}

      <footer
        style={{
          padding: "20px 24px calc(28px + env(safe-area-inset-bottom))",
          textAlign: "center",
          borderTop: "1px solid rgba(255,255,255,0.05)",
        }}
      >
        <span
          style={{
            fontFamily: '"DM Sans", sans-serif',
            fontSize: "0.62rem",
            color: "var(--muted-foreground)",
            display: "block",
            marginBottom: 8,
          }}
        >
          © 2026 KILANY (M) SDN BHD
        </span>
        <div
          style={{
            fontFamily: '"DM Sans", sans-serif',
            fontSize: "0.62rem",
            color: "var(--muted-foreground)",
          }}
        >
          <a href="/privacy" style={{ color: "var(--muted-foreground)", textDecoration: "none" }}>
            Privacy
          </a>{" "}
          ·{" "}
          <a href="/terms" style={{ color: "var(--muted-foreground)", textDecoration: "none" }}>
            Terms
          </a>
        </div>
      </footer>

      {/* iOS Install Modal */}
      {showIosModal && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 50,
            background: "rgba(0,0,0,0.85)",
          }}
          onClick={() => setShowIosModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: "fixed",
              bottom: 0,
              left: 0,
              right: 0,
              maxWidth: 448,
              margin: "0 auto",
              background: "var(--background)",
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: "24px 24px calc(24px + env(safe-area-inset-bottom))",
              borderTop: "1px solid rgba(255,255,255,0.08)",
            }}
          >
            <h2
              style={{
                fontFamily: '"Space Grotesk", sans-serif',
                fontSize: "1.1rem",
                fontWeight: 700,
                color: "var(--foreground)",
                marginBottom: 16,
              }}
            >
              Add to Home Screen
            </h2>
            {[
              "Tap the Share icon 📤 at the bottom of Safari",
              "Scroll down and tap 'Add to Home Screen'",
              "Tap 'Add' in the top right corner",
            ].map((step, i) => (
              <div
                key={i}
                style={{
                  display: "flex",
                  flexDirection: "row",
                  gap: 12,
                  alignItems: "flex-start",
                  marginBottom: 12,
                  fontFamily: '"DM Sans", sans-serif',
                  fontSize: "0.88rem",
                  color: "var(--foreground)",
                }}
              >
                <span style={{ color: "var(--primary)", fontWeight: 700 }}>{i + 1}.</span>
                <span>{step}</span>
              </div>
            ))}
            <button
              type="button"
              onClick={() => {
                setShowIosModal(false);
                triggerCelebrate();
              }}
              style={{
                width: "100%",
                height: 48,
                background: "var(--primary)",
                color: "#000",
                borderRadius: 24,
                fontFamily: '"Space Grotesk", sans-serif',
                fontWeight: 700,
                border: "none",
                cursor: "pointer",
                marginTop: 20,
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
