/**
 * Spec 036 A50/A51 — the only source for public icon and social metadata.
 * The static fallbacks continue to work before any owner image is published.
 * This module is pure and may be imported by both SSR and the browser.
 */
export type SocialSlot = "global_wide" | "global_portrait" | "play_wide" | "play_portrait";
export type SocialImage = {
  url: string;
  width: number;
  height: number;
  type: "image/jpeg" | "image/png" | "image/webp";
  version: string;
};

export type PublishedBranding = {
  source?: "database" | "fallback";
  iconVersion: string;
  icon192: string;
  icon512: string;
  maskable512: string;
  favicon16: string;
  favicon32: string;
  favicon48: string;
  apple180: string;
  social: Partial<Record<SocialSlot, SocialImage>>;
};

export const FALLBACK_PUBLIC_BRANDING: PublishedBranding = {
  source: "fallback",
  iconVersion: "1780500000",
  icon192: "/android-chrome-192x192.png?v=1780500000",
  icon512: "/android-chrome-512x512.png?v=1780500000",
  maskable512: "/maskable-icon-512x512.png?v=1780500000",
  favicon16: "/favicon-16x16.png?v=1780500000",
  favicon32: "/favicon-32x32.png?v=1780500000",
  favicon48: "/favicon-48x48.png?v=1780500000",
  apple180: "/apple-touch-icon.png?v=1780500000",
  social: {
    global_wide: {
      url: "https://ilwirsports.app/og-default.jpg?v=3",
      width: 1200,
      height: 630,
      type: "image/jpeg",
      version: "3",
    },
    play_wide: {
      url: "https://storage.googleapis.com/gpt-engineer-file-uploads/gG6O6m9PaBam13lJ7c7dG0ozGqN2/social-images/social-1779252337000-ChatGPT_Image_May_12,_2026,_05_53_43_PM.webp",
      width: 1200,
      height: 630,
      type: "image/webp",
      version: "legacy",
    },
  },
};

export type IconAssetRow = {
  version_hash?: string | null;
  generated_paths?: Record<string, unknown> | null;
};

export type SocialAssetRow = {
  slot?: string | null;
  storage_path?: string | null;
  version_hash?: string | null;
  mime_type?: string | null;
  width?: number | null;
  height?: number | null;
};

export const SOCIAL_SIZES = {
  global_wide: { width: 1200, height: 630 },
  global_portrait: { width: 1080, height: 1350 },
  play_wide: { width: 1200, height: 630 },
  play_portrait: { width: 1080, height: 1350 },
} as const;

/** Newly uploaded portraits use 4:5, but historic 9:16 publications remain public
 * and accurately reported until the owner explicitly converts/replaces them. */
export function isSupportedSocialSize(
  slot: SocialSlot,
  width: number | null | undefined,
  height: number | null | undefined,
): boolean {
  const current = SOCIAL_SIZES[slot];
  return (
    width === current.width &&
    (height === current.height || (slot.endsWith("_portrait") && height === 1920))
  );
}

export function resolvePublicBranding(
  icon: IconAssetRow | null,
  socials: readonly SocialAssetRow[],
  getPublicUrl: (storagePath: string) => string,
): PublishedBranding {
  const result: PublishedBranding = {
    ...FALLBACK_PUBLIC_BRANDING,
    social: { ...FALLBACK_PUBLIC_BRANDING.social },
  };
  const v = icon?.version_hash ?? "";
  const paths = icon?.generated_paths ?? {};
  if (/^[a-f0-9]{16}$/i.test(v)) {
    const iconPath = (filename: string, fallback: string): string => {
      const path = paths[filename];
      return typeof path === "string" && path === `sets/${v}/${filename}`
        ? getPublicUrl(path)
        : fallback;
    };
    result.icon192 = iconPath("icon-192.png", result.icon192);
    result.icon512 = iconPath("icon-512.png", result.icon512);
    result.maskable512 = iconPath("icon-maskable-512.png", result.maskable512);
    result.favicon16 = iconPath("favicon-16.png", result.favicon16);
    result.favicon32 = iconPath("favicon-32.png", result.favicon32);
    result.favicon48 = iconPath("favicon-48.png", result.favicon48);
    result.apple180 = iconPath("apple-touch-180.png", result.apple180);
    result.iconVersion = v;
  }
  const acceptedSlots = new Set<SocialSlot>();
  for (const row of socials) {
    if (typeof row.slot !== "string" || !Object.hasOwn(SOCIAL_SIZES, row.slot)) continue;
    const slot = row.slot as SocialSlot;
    const hash = row.version_hash ?? "";
    const expected = `social/${slot}/${hash}.jpg`;
    if (
      !/^[a-f0-9]{16}$/i.test(hash) ||
      row.storage_path !== expected ||
      row.mime_type !== "image/jpeg" ||
      !isSupportedSocialSize(slot, row.width, row.height)
    )
      continue;
    result.social[slot] = {
      url: getPublicUrl(expected),
      width: row.width!,
      height: row.height!,
      type: "image/jpeg",
      version: hash,
    };
    acceptedSlots.add(slot);
  }
  // Portrait-only publication must not leave a legacy wide image looking active.
  // A crawler can use the selected portrait as the primary card image, even
  // though the platform still determines the rendered aspect ratio.
  for (const prefix of ["global", "play"] as const) {
    if (acceptedSlots.has(`${prefix}_portrait`) && !acceptedSlots.has(`${prefix}_wide`)) {
      delete result.social[`${prefix}_wide`];
    }
  }
  return result;
}

/** New-share URL for a published image. A different URL may prompt an external
 * crawler to re-fetch, but cannot change an old WhatsApp message or guarantee
 * WhatsApp's choice of card layout. Canonical metadata remains on the base path. */
export function versionedSocialShareUrl(route: "global" | "play", image: SocialImage): string {
  const url = new URL(route === "play" ? "/play" : "/", "https://ilwirsports.app");
  if (/^[0-9a-f]{16}$/i.test(image.version)) {
    url.searchParams.set("preview", image.version);
  }
  return url.toString();
}

/** The root route owns the published branding loader, so a leaf route's head
 * reads it back from the router matches instead of loading it again. Falls back
 * to the static default when the root loader data is absent (tests, failed load). */
export function brandingFromMatches(matches: unknown): PublishedBranding {
  const list = Array.isArray(matches) ? matches : [];
  for (const m of list) {
    const b = (m as { loaderData?: { branding?: PublishedBranding } } | null)?.loaderData?.branding;
    if (b?.social) return b;
  }
  return FALLBACK_PUBLIC_BRANDING;
}

export function socialForRoute(branding: PublishedBranding, route: "global" | "play") {
  const prefix = route === "play" ? "play" : "global";
  return (
    branding.social[`${prefix}_wide`] ??
    branding.social[`${prefix}_portrait`] ??
    FALLBACK_PUBLIC_BRANDING.social.global_wide!
  );
}
