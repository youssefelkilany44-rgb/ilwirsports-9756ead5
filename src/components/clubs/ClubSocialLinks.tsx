/**
 * ClubSocialLinks — the one-tap social rail on a club page.
 *
 * Purely presentational: it takes the rows as a prop rather than fetching, so it
 * renders in a test without the server, and so it can be mounted the moment the
 * `club_social_links` read path (migration 20260824160500) is wired without this
 * component changing at all.
 *
 * Platform keys mirror the server enum exactly (instagram · tiktok · youtube · x
 * · facebook · whatsapp · telegram · website). Anything outside that set is
 * dropped rather than rendered as a broken chip.
 */
import { Instagram, Youtube, Facebook, Send, Globe, MessageCircle } from "lucide-react";

export type ClubSocialLink = {
  id?: string;
  platform: string;
  url: string;
};

type PlatformMeta = {
  label: string;
  icon: React.ReactNode;
  /** Brand-ish accent, kept subtle so the rail stays ILWIR-first. */
  tone: string;
};

/** Inline marks for the two platforms lucide does not ship. */
function TikTokMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-4" aria-hidden="true">
      <path d="M16.5 3c.3 2.1 1.6 3.6 3.5 3.8v2.4c-1.3.1-2.6-.3-3.7-1v5.9a5.6 5.6 0 1 1-4.9-5.6v2.5a3.1 3.1 0 1 0 2.4 3V3h2.7z" />
    </svg>
  );
}

function WhatsAppMark() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="size-4" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-8.6 15L2 22l5.1-1.3A10 10 0 1 0 12 2zm5.2 14c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.7-.1a12 12 0 0 1-6.8-6c-.5-.9-.8-1.8-.8-2.6 0-.9.5-1.5.9-1.8.2-.2.4-.3.6-.3h.5c.2 0 .4 0 .6.5l.8 1.9c0 .2 0 .3-.1.5l-.4.5c-.1.2-.3.3-.1.6a8 8 0 0 0 3.6 3.2c.3.1.5.1.6-.1l.7-.8c.2-.2.3-.2.6-.1l1.8.9c.3.1.4.2.4.4v.9z" />
    </svg>
  );
}

const PLATFORMS: Record<string, PlatformMeta> = {
  whatsapp: { label: "WhatsApp", icon: <WhatsAppMark />, tone: "hover:text-emerald-glow" },
  instagram: { label: "Instagram", icon: <Instagram className="size-4" />, tone: "hover:text-pink-400" },
  tiktok: { label: "TikTok", icon: <TikTokMark />, tone: "hover:text-pearl" },
  facebook: { label: "Facebook", icon: <Facebook className="size-4" />, tone: "hover:text-blue-400" },
  youtube: { label: "YouTube", icon: <Youtube className="size-4" />, tone: "hover:text-red-400" },
  x: { label: "X", icon: <MessageCircle className="size-4" />, tone: "hover:text-pearl" },
  telegram: { label: "Telegram", icon: <Send className="size-4" />, tone: "hover:text-sky-400" },
  website: { label: "Website", icon: <Globe className="size-4" />, tone: "hover:text-gold" },
};

/** The order the rail renders in — community first, broadcast last. */
export const SOCIAL_RAIL_ORDER = [
  "whatsapp",
  "instagram",
  "tiktok",
  "facebook",
  "youtube",
  "x",
  "telegram",
  "website",
] as const;

/** Drop unknown platforms and de-duplicate, then sort into rail order. */
export function orderSocialLinks(links: ClubSocialLink[]): ClubSocialLink[] {
  const seen = new Set<string>();
  const known = links.filter((l) => {
    const p = (l.platform ?? "").toLowerCase();
    if (!PLATFORMS[p] || !l.url || seen.has(p)) return false;
    seen.add(p);
    return true;
  });
  const rank = (p: string) => {
    const i = (SOCIAL_RAIL_ORDER as readonly string[]).indexOf(p.toLowerCase());
    return i === -1 ? 99 : i;
  };
  return [...known].sort((a, b) => rank(a.platform) - rank(b.platform));
}

export function ClubSocialLinks({
  links,
  className = "",
}: {
  links: ClubSocialLink[];
  className?: string;
}) {
  const ordered = orderSocialLinks(links ?? []);
  if (ordered.length === 0) return null;

  return (
    <nav aria-label="Club social links" className={`flex flex-wrap items-center gap-2 ${className}`}>
      {ordered.map((l) => {
        const meta = PLATFORMS[l.platform.toLowerCase()];
        return (
          <a
            key={l.platform}
            href={l.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            aria-label={meta.label}
            title={meta.label}
            className={`grid size-9 place-items-center rounded-full border border-border bg-card/70 text-mist backdrop-blur transition-colors ${meta.tone}`}
          >
            {meta.icon}
          </a>
        );
      })}
    </nav>
  );
}
