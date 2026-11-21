import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  FALLBACK_PUBLIC_BRANDING,
  resolvePublicBranding,
  socialForRoute,
  versionedSocialShareUrl,
  SOCIAL_SIZES,
  type SocialAssetRow,
} from "@/lib/public-branding";
import { socialCropBox, socialFitBox } from "@/lib/social-image-resize";
import { hasPngMagic } from "@/lib/icon-resize";

const code = (relativePath: string) => readFileSync(relativePath, "utf8");
const origin = (path: string) => "https://cdn.ilwirsports.app/branding/" + path;
const hash = "ab0123456789cdef";
const icon = {
  version_hash: hash,
  generated_paths: Object.fromEntries(
    [
      "icon-192.png",
      "icon-512.png",
      "icon-maskable-512.png",
      "favicon-16.png",
      "favicon-32.png",
      "favicon-48.png",
      "apple-touch-180.png",
    ].map((name) => [name, `sets/${hash}/${name}`]),
  ),
};
const social = (
  slot: "global_wide" | "global_portrait" | "play_wide" | "play_portrait",
): SocialAssetRow => ({
  slot,
  storage_path: `social/${slot}/${hash}.jpg`,
  version_hash: hash,
  mime_type: "image/jpeg",
  ...SOCIAL_SIZES[slot],
});

describe("Spec036 A50/A51 public branding single source", () => {
  it("preserves the current public icon/OG and play URL until an owner publishes", () => {
    const current = resolvePublicBranding(null, [], origin);
    expect(current).toEqual(FALLBACK_PUBLIC_BRANDING);
    expect(socialForRoute(current, "global").url).toContain("/og-default.jpg?v=3");
    expect(socialForRoute(current, "play").url).toContain("social-images/");
    expect(current.social.global_portrait).toBeUndefined();
  });

  it("selects valid content-addressed icon sizes including maskable and Apple", () => {
    const value = resolvePublicBranding(icon, [], origin);
    expect(value.iconVersion).toBe(hash);
    expect(value.icon192).toBe(origin(`sets/${hash}/icon-192.png`));
    expect(value.icon512).toBe(origin(`sets/${hash}/icon-512.png`));
    expect(value.maskable512).toBe(origin(`sets/${hash}/icon-maskable-512.png`));
    expect(value.apple180).toBe(origin(`sets/${hash}/apple-touch-180.png`));
    expect(value.favicon32).toBe(origin(`sets/${hash}/favicon-32.png`));
  });

  it("refuses bad hashes, unrelated paths and missing icon slots without injecting them into SSR", () => {
    expect(
      resolvePublicBranding(
        {
          version_hash: "../outside",
          generated_paths: icon.generated_paths,
        },
        [],
        origin,
      ).icon192,
    ).toBe(FALLBACK_PUBLIC_BRANDING.icon192);
    expect(
      resolvePublicBranding(
        {
          version_hash: hash,
          generated_paths: { "icon-192.png": "https://evil.test/icon.png" },
        },
        [],
        origin,
      ).icon192,
    ).toBe(FALLBACK_PUBLIC_BRANDING.icon192);
  });

  it("publishes general and /play independently; accepts wide and portrait as distinct slots", () => {
    const all = resolvePublicBranding(
      icon,
      [
        social("global_wide"),
        social("global_portrait"),
        social("play_wide"),
        social("play_portrait"),
      ],
      origin,
    );
    expect(socialForRoute(all, "global").url).toContain("social/global_wide/");
    expect(socialForRoute(all, "play").url).toContain("social/play_wide/");
    expect(all.social.global_portrait).toMatchObject({ width: 1080, height: 1350 });
    expect(all.social.play_portrait?.url).toContain("social/play_portrait/");
    expect(all.social.play_wide).toMatchObject({ width: 1200, height: 630 });
  });

  it("rejects a mislabeled slot, a swapped path and a mismatched aspect ratio", () => {
    const bad: SocialAssetRow[] = [
      { ...social("play_wide"), storage_path: `social/global_wide/${hash}.jpg` },
      { ...social("global_wide"), width: 1080 },
      { ...social("play_portrait"), slot: "pay_private" },
    ];
    const result = resolvePublicBranding(null, bad, origin);
    expect(result.social.play_wide).toEqual(FALLBACK_PUBLIC_BRANDING.social.play_wide);
    expect(result.social.global_wide).toEqual(FALLBACK_PUBLIC_BRANDING.social.global_wide);
    expect(result.social.play_portrait).toBeUndefined();
  });

  it("generates exact aspect-ratio centre crops from landscape and portrait source images", () => {
    expect(socialCropBox(1920, 1080, "global_wide").sw).toBeCloseTo(1920);
    const portrait = socialCropBox(1920, 1080, "play_portrait");
    expect(portrait.sh).toBe(1080);
    expect(portrait.sw).toBeCloseTo(864);
    expect(() => socialCropBox(0, 0, "global_wide")).toThrow("Invalid image dimensions");
  });
});

describe("Spec036 A50/A51 public routing and publication security", () => {
  it("accepts real PNG signatures only, not spoofed file types", () => {
    expect(hasPngMagic(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
    expect(hasPngMagic(new Uint8Array([255, 216, 255, 224, 0, 16, 74, 70]))).toBe(false);
    expect(hasPngMagic(new Uint8Array([137, 80, 78]))).toBe(false);
    const source = code("src/lib/icon-resize.ts");
    expect(source).toContain('masterFile.type !== "image/png"');
    expect(source).toContain("masterFile.size > 12 * 1024 * 1024");
  });
  it("uses fresh published metadata in the root and a separate /play image", () => {
    const root = code("src/routes/__root.tsx");
    const play = code("src/routes/play.tsx");
    expect(root).toContain("getPublishedBranding().catch(() => FALLBACK_PUBLIC_BRANDING)");
    expect(root).toContain('socialForRoute(branding, raw === "/play" ? "play" : "global")');
    expect(root).toContain('href: "/manifest.webmanifest"');
    expect(root).toContain("branding.icon192");
    expect(root).toContain("branding.apple180");
    expect(play).toContain('socialForRoute(loaderData ?? FALLBACK_PUBLIC_BRANDING, "play").url');
    expect(play).toContain('{ name: "twitter:image"');
    expect(root).toContain("portraitSocial");
  });

  it("returns a dynamic same-origin manifest preserving PWA identity and validating cache behaviour", () => {
    const route = code("src/routes/manifest[.]webmanifest.ts");
    expect(route).toContain('"/manifest.webmanifest"');
    expect(route).toContain('id: "/?source=pwa"');
    expect(route).toContain('start_url: "/?source=pwa"');
    expect(route).toContain("brand.maskable512");
    expect(route).toContain("max-age=0, must-revalidate");
  });

  it("guards each publication with authenticated admin role and atomic DB writes", () => {
    const migration = code(
      "supabase/migrations/20261111100000_spec036_dynamic_branding_publication.sql",
    );
    expect(migration).toContain("SET lock_timeout = '8s'");
    expect(migration).toContain("public.has_role(auth.uid(), 'admin'::public.app_role)");
    expect(migration).toContain("SECURITY DEFINER SET search_path = ''");
    expect(migration).toContain(
      "CREATE UNIQUE INDEX IF NOT EXISTS branding_social_active_per_slot",
    );
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.publish_branding_icon");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.publish_branding_social_asset");
    expect(migration).toContain("CREATE OR REPLACE FUNCTION public.restore_branding_social_asset");
    expect(migration).toContain("REVOKE ALL ON FUNCTION");
    expect(migration).toContain("ON CONFLICT (slot,version_hash) DO UPDATE SET active=true");
    expect(code("src/routes/admin.branding.tsx")).not.toContain("Deactive previous + insert");
  });

  it("only uploads verified content-addressed files, never untrusted remote URLs", () => {
    const component = code("src/components/admin/BrandingSocialUploadCard.tsx");
    expect(component).toContain("prepareSocialImage(file, slot)");
    expect(component).toContain('from("branding")');
    expect(component).toContain(".upload(");
    expect(component).toContain("publish_branding_social_asset");
    expect(component).toContain('cacheControl: "31536000"');
    expect(component).toContain("upsert: false");
    expect(component).toContain('String(uploadError.statusCode) !== "409"');
    const admin = code("src/routes/admin.branding.tsx");
    expect(admin).toContain('slot="global_wide"');
    expect(admin).toContain('slot="global_portrait"');
    expect(admin).toContain('slot="play_wide"');
    expect(admin).toContain('slot="play_portrait"');
    expect(admin).toContain("router.invalidate({ sync: true })");
  });
});

describe("Spec036 R236 truthful branding projection and clear controls", () => {
  it("uses portrait as the effective image only when no wide upload is active", () => {
    const onlyPortrait = resolvePublicBranding(null, [social("play_portrait")], origin);
    expect(onlyPortrait.social.play_wide).toBeUndefined();
    expect(socialForRoute(onlyPortrait, "play").url).toContain("/social/play_portrait/");
    const onlyGlobalPortrait = resolvePublicBranding(null, [social("global_portrait")], origin);
    expect(onlyGlobalPortrait.social.global_wide).toBeUndefined();
    expect(socialForRoute(onlyGlobalPortrait, "global").url).toContain("/social/global_portrait/");
  });

  it("still preserves built-in wide previews with no uploads", () => {
    expect(socialForRoute(FALLBACK_PUBLIC_BRANDING, "global").url).toContain("og-default");
    expect(socialForRoute(FALLBACK_PUBLIC_BRANDING, "play").url).toContain("social-images");
  });

  it("shows global and /play current visitor previews and reversible admin controls", () => {
    const admin = code("src/routes/admin.branding.tsx");
    const card = code("src/components/admin/BrandingSocialUploadCard.tsx");
    expect(admin).toContain("/play effective visitor preview");
    expect(admin).toContain("Global portrait");
    expect(admin).toContain("Delete / unpublish master icon");
    expect(admin).toContain("clear_branding_icon");
    expect(admin).toContain('next.source !== "database"');
    expect(admin).toContain('setPublishedStatus("confirmed")');
    expect(card).toContain("clear_branding_social_asset");
    expect(card).toContain("Delete / unpublish image");
  });

  it("does not silently claim a failed service projection was checked", () => {
    const server = code("src/lib/public-branding.server.ts");
    expect(server).toContain("if (icons.error || social.error)");
    expect(server).toContain('source: "database"');
    const migration = code(
      "supabase/migrations/20261121041500_spec036_r236_branding_publication_correctness.sql",
    );
    expect(migration).toContain(
      "GRANT SELECT ON TABLE public.branding_social_assets TO service_role",
    );
    expect(migration).toContain("pg_advisory_xact_lock");
    expect(migration).toContain("clear_branding_icon");
    expect(migration).toContain("clear_branding_social_asset");
  });
});

describe("Spec036 R237 homepage published global image precedence", () => {
  it("does not shadow the root published OG/Twitter image with a hard-coded homepage default", () => {
    const home = code("src/routes/_tabs.index.tsx");
    const root = code("src/routes/__root.tsx");
    expect(home).not.toContain(
      '{ property: "og:image", content: "https://ilwirsports.app/og-default.jpg?v=3" }',
    );
    expect(home).not.toContain(
      '{ name: "twitter:image", content: "https://ilwirsports.app/og-default.jpg?v=3" }',
    );
    expect(home).toContain(
      '{ property: "og:title", content: "ILWIR Sports — Play with the Ummah" }',
    );
    expect(home).toContain('rel: "canonical", href: "https://ilwirsports.app/"');
    expect(root).toContain('socialForRoute(branding, raw === "/play" ? "play" : "global")');
    expect(root).toContain('{ property: "og:image", content: selectedSocial.url }');
    expect(root).toContain('{ name: "twitter:image", content: selectedSocial.url }');
    expect(root).toContain('{ property: "og:image:width", content: String(selectedSocial.width) }');
    expect(root).toContain(
      '{ property: "og:image:height", content: String(selectedSocial.height) }',
    );
  });
});

describe("Spec036 R238 four-to-five portrait upgrade with legacy compatibility", () => {
  it("prefers 1080×1350 while preserving previously published 1080×1920 originals", () => {
    expect(SOCIAL_SIZES.global_portrait).toEqual({ width: 1080, height: 1350 });
    expect(SOCIAL_SIZES.play_portrait).toEqual({ width: 1080, height: 1350 });
    const legacy = { ...social("play_portrait"), height: 1920 };
    const current = resolvePublicBranding(null, [legacy], origin);
    expect(socialForRoute(current, "play")).toMatchObject({ width: 1080, height: 1920 });
    expect(current.social.play_wide).toBeUndefined();
    const next = resolvePublicBranding(null, [social("play_portrait")], origin);
    expect(socialForRoute(next, "play")).toMatchObject({ width: 1080, height: 1350 });
    expect(
      resolvePublicBranding(null, [{ ...legacy, height: 1400 }], origin).social.play_portrait,
    ).toBeUndefined();
  });

  it("fits the full legacy poster and full wide artwork into final images without cropping", () => {
    const portrait = socialFitBox(1080, 1920, "play_portrait");
    expect(portrait.dh).toBeCloseTo(1350);
    expect(portrait.dw).toBeCloseTo(759.375);
    expect(portrait.dx).toBeCloseTo(160.3125);
    expect(portrait.dy).toBe(0);
    const landscape = socialFitBox(1200, 630, "global_wide");
    expect(landscape).toEqual({ dx: 0, dy: 0, dw: 1200, dh: 630 });
    expect(() => socialFitBox(0, 2000, "play_portrait")).toThrow("Invalid image dimensions");
    const source = code("src/lib/social-image-resize.ts");
    expect(source).toContain("socialFitBox(image.naturalWidth, image.naturalHeight, slot)");
    expect(source).toContain('context.fillStyle = "#0a0f0d"');
    expect(source).toContain("blob.size < 600_000");
    expect(source).not.toContain("context.drawImage(image, sx, sy, sw, sh");
  });

  it("has explicit voluntary conversion and a non-destructive legacy notice", () => {
    const card = code("src/components/admin/BrandingSocialUploadCard.tsx");
    const admin = code("src/routes/admin.branding.tsx");
    expect(card).toContain("1080×1350 (4:5)");
    expect(card).toContain("isLegacyPortrait");
    expect(card).toContain("Convert existing image to 4:5");
    expect(card).toContain("window.confirm");
    expect(card).toContain("await publish(new File");
    expect(admin).toContain("preferred 1080×1350 (4:5)");
    expect(admin).toContain("aspect-[40/21] w-full object-contain");
  });
});

describe("Spec036 R239 live publication and WhatsApp cache separation", () => {
  it("creates a canonical-safe, image-versioned link for new shares only", () => {
    const branding = resolvePublicBranding(
      null,
      [social("global_wide"), social("play_portrait")],
      origin,
    );
    expect(versionedSocialShareUrl("global", socialForRoute(branding, "global"))).toBe(
      "https://ilwirsports.app/?preview=ab0123456789cdef",
    );
    expect(versionedSocialShareUrl("play", socialForRoute(branding, "play"))).toBe(
      "https://ilwirsports.app/play?preview=ab0123456789cdef",
    );
    expect(versionedSocialShareUrl("global", FALLBACK_PUBLIC_BRANDING.social.global_wide!)).toBe(
      "https://ilwirsports.app/",
    );
    expect(versionedSocialShareUrl("play", FALLBACK_PUBLIC_BRANDING.social.play_wide!)).toBe(
      "https://ilwirsports.app/play",
    );
  });

  it("uses an uncached POST admin projection and synchronized head invalidation", () => {
    const functions = code("src/lib/public-branding.functions.ts");
    const page = code("src/routes/admin.branding.tsx");
    const card = code("src/components/admin/BrandingSocialUploadCard.tsx");
    expect(functions).toContain('getPublishedBranding = createServerFn({ method: "GET" })');
    expect(functions).toContain('refreshPublishedBranding = createServerFn({ method: "POST" })');
    expect(page).toContain("const next = await refreshPublishedBranding()");
    expect(page).toContain("request === refreshSequence.current");
    expect(page).toContain("setPublished(confirmed)");
    expect(page).toContain("await router.invalidate({ sync: true })");
    expect(page).toContain('new BroadcastChannel("ilwir-branding-updated")');
    expect(page).toContain("window.setInterval(refreshVisible, 12_000)");
    expect(page).toContain("document.visibilityState");
    expect(page).toContain("versionedSocialShareUrl(route, asset)");
    expect(page).toContain("Copy versioned /play sharing link");
    expect(page).toContain("Copy versioned global sharing link");
    expect(card).toContain("await onPublished({ slot, version })");
    expect(card).toContain("let savedToDatabase = false");
    expect(card).toContain("This page will refresh automatically.");
    expect(card).toContain("WhatsApp may retain old cards");
    expect(page).not.toContain("void router.invalidate().catch");
  });
});
