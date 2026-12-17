// Read-time helper for the now-private `gallery-media` bucket.
//
// - `extractGalleryPath` accepts either a raw storage path or a legacy
//   public URL (https://.../storage/v1/object/public/gallery-media/<path>)
//   and returns the canonical object path inside the bucket.
// - `getSignedGalleryUrl` mints a short-lived signed URL and caches it in
//   memory until just before it expires.
// - `useGalleryUrl` is a tiny React hook that resolves a raw URL/path to a
//   currently-valid signed URL, falling back to the input while loading.
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

const BUCKET = "gallery-media";
const TTL_SECONDS = 600; // 10 min: limits link reuse after access is withdrawn
const REFRESH_SAFETY_MS = 60_000;

type CacheEntry = { url: string; expiresAt: number; inflight?: Promise<string> };
const cache = new Map<string, CacheEntry>();

export function isGalleryMediaUrl(input: string | null | undefined): boolean {
  if (!input) return false;
  return input.includes(`/storage/v1/object/`) && input.includes(`/${BUCKET}/`);
}

/**
 * Pull the in-bucket path out of either a storage path or a Supabase
 * Storage URL (public, sign, or authenticated form). Returns null if the
 * input doesn't look like a gallery-media reference.
 */
export function extractGalleryPath(input: string | null | undefined): string | null {
  if (!input) return null;
  // Already a bare path: contains no protocol and no leading slash.
  if (!/^https?:\/\//i.test(input)) {
    return input.replace(/^\/+/, "");
  }
  try {
    const u = new URL(input);
    // Patterns:
    //  /storage/v1/object/public/gallery-media/<path>
    //  /storage/v1/object/sign/gallery-media/<path>
    //  /storage/v1/object/authenticated/gallery-media/<path>
    //  /storage/v1/render/image/{public|sign|authenticated}/gallery-media/<path>
    const m = u.pathname.match(
      /\/storage\/v1\/(?:object|render\/image)\/(?:public|sign|authenticated)\/gallery-media\/(.+)$/,
    );
    return m ? decodeURIComponent(m[1]) : null;
  } catch {
    return null;
  }
}

export async function getSignedGalleryUrl(pathOrUrl: string): Promise<string> {
  const path = extractGalleryPath(pathOrUrl);
  if (!path) return pathOrUrl;

  const now = Date.now();
  const cached = cache.get(path);
  if (cached && cached.expiresAt - REFRESH_SAFETY_MS > now) return cached.url;
  if (cached?.inflight) return cached.inflight;

  const inflight = (async () => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, TTL_SECONDS);
    if (error || !data?.signedUrl) {
      // Fall back to original input so the caller doesn't crash; the image
      // will simply 403 if the user can't read it.
      throw error ?? new Error("Could not sign gallery URL");
    }
    cache.set(path, {
      url: data.signedUrl,
      expiresAt: now + TTL_SECONDS * 1000,
    });
    return data.signedUrl;
  })();

  cache.set(path, {
    url: cached?.url ?? pathOrUrl,
    expiresAt: cached?.expiresAt ?? 0,
    inflight,
  });

  try {
    return await inflight;
  } catch {
    return pathOrUrl;
  }
}

/** Hook: returns a signed URL for a gallery-media reference, refreshing before expiry. */
export function useGalleryUrl(rawUrlOrPath: string | null | undefined): string | null {
  const [resolved, setResolved] = useState<string | null>(() => {
    if (!rawUrlOrPath) return null;
    const path = extractGalleryPath(rawUrlOrPath);
    if (!path) return rawUrlOrPath;
    const cached = cache.get(path);
    if (cached && cached.expiresAt - REFRESH_SAFETY_MS > Date.now()) return cached.url;
    return rawUrlOrPath;
  });

  useEffect(() => {
    if (!rawUrlOrPath) {
      setResolved(null);
      return;
    }
    const path = extractGalleryPath(rawUrlOrPath);
    if (!path) {
      setResolved(rawUrlOrPath);
      return;
    }
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sign = () => {
      getSignedGalleryUrl(rawUrlOrPath)
        .then((url) => {
          if (cancelled) return;
          setResolved(url);
          // Re-sign shortly before the link expires while the view stays open.
          const expiresAt = cache.get(path)?.expiresAt ?? 0;
          const wait = expiresAt - REFRESH_SAFETY_MS - Date.now();
          if (wait > 0) timer = setTimeout(sign, wait + 1000);
        })
        .catch(() => {
          if (!cancelled) setResolved(rawUrlOrPath);
        });
    };
    sign();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [rawUrlOrPath]);

  return resolved;
}
