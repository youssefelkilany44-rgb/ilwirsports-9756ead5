/**
 * ClubCrest — the club's identity mark, in one component, everywhere.
 *
 * Before this there were three fallbacks for a club with no uploaded logo: a
 * `Crown` on the list card, a `Trophy` on the detail hero, and a generic tile on
 * the public SEO page. They were all the SAME mark for every club, so a
 * directory of 113 hubs rendered as 113 identical squares and the tab read as a
 * dead grid. A club now always has a crest — an uploaded one if it has it, a
 * generated one derived from its own id if it does not.
 *
 * See club-crest.ts for why the palette set is curated rather than a hue wheel.
 */
import { useId } from "react";
import { clubCrest, crestPath } from "@/lib/club-crest";
import { SmartImage } from "@/components/SmartImage";

/**
 * An uploaded crest goes through SmartImage, not a hand-built transform URL.
 *
 * This component used to build its own /storage/v1/render/image/ URL to get a
 * 1254x1254 2.7 MB upload down to ~22 KB at retina size. That rendition is a
 * paid Supabase add-on and this tenant does not have it, so the endpoint answers
 * 403 FeatureNotEnabled and the crest painted broken. A URL built here also
 * bypassed the capability flag in img.ts, which is why every other image was
 * fixed by one change and this one was not: going through SmartImage means the
 * original object is served instead, and the day the add-on is enabled the
 * renditions come back with no second change here.
 */
type Props = {
  club: { id?: string | null; name?: string | null; logo_url?: string | null };
  /** Rendered size in px. The monogram and rim scale with it. */
  size?: number;
  className?: string;
};

export function ClubCrest({ club, size = 48, className }: Props) {
  // Gradient ids are document-global in SVG. A list renders many crests at once,
  // so a fixed id would make every crest after the first inherit the first one's
  // colours — the exact "they all look the same" bug, reintroduced.
  const uid = useId().replace(/:/g, "");
  const { initials, palette, shape } = clubCrest(club);

  if (club.logo_url) {
    return (
      <SmartImage
        src={club.logo_url}
        alt=""
        width={size}
        height={size}
        className={"h-full w-full object-cover " + (className ?? "")}
      />
    );
  }

  const path = crestPath(shape);
  // Two letters need to sit narrower than one or they collide with the rim.
  const fontSize = initials.length > 1 ? 23 : 30;

  return (
    <svg
      viewBox="0 0 64 64"
      width={size}
      height={size}
      role="img"
      aria-label={club.name ? `${club.name} crest` : "Club crest"}
      className={className}
    >
      <defs>
        <linearGradient id={`cb-${uid}`} x1="18%" y1="0%" x2="82%" y2="100%">
          <stop offset="0%" stopColor={palette.from} />
          <stop offset="100%" stopColor={palette.to} />
        </linearGradient>
        {/* Struck-metal highlight: a badge catches light on its upper-left. */}
        <linearGradient id={`cs-${uid}`} x1="0%" y1="0%" x2="60%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.26" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`cc-${uid}`}>
          <path d={path} />
        </clipPath>
      </defs>

      <path d={path} fill={`url(#cb-${uid})`} />
      <g clipPath={`url(#cc-${uid})`}>
        <path d={path} fill={`url(#cs-${uid})`} />
      </g>
      <path
        d={path}
        fill="none"
        stroke={palette.rim}
        strokeOpacity="0.55"
        strokeWidth="2"
      />
      <text
        x="32"
        y="34"
        textAnchor="middle"
        dominantBaseline="central"
        fill={palette.rim}
        fontSize={fontSize}
        fontWeight="700"
        letterSpacing="0.5"
        style={{ fontFamily: "var(--font-display, system-ui), sans-serif" }}
      >
        {initials}
      </text>
    </svg>
  );
}
