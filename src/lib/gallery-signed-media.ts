/**
 * Gallery media lives in a PRIVATE storage bucket. getPublicUrl is not a
 * download credential. Resolve only authorized, storage-backed gallery paths.
 * Signing is delegated to the current Supabase client and remains subject to
 * its authenticated storage.objects SELECT RLS.
 */
// 10 minutes: limits link reuse after club or session access is withdrawn.
export const GALLERY_SIGNED_URL_TTL = 600;
const ROOT = "/storage/v1/object/";
const URL_PREFIXES = ["public/", "authenticated/", "sign/"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function safeGalleryStoragePath(path: string | null | undefined, albumId?: string): string | null {
  if (!path || path.length > 420 || path.includes("\\") || path.includes("..") || path.includes("?") || path.includes("#")) return null;
  const sections = path.split("/");
  if (sections.length !== 3 || !UUID.test(sections[0])) return null;
  const [owner, scope, filename] = sections;
  if (scope !== "covers" && !UUID.test(scope)) return null;
  if (albumId && scope !== albumId) return null;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,220}$/.test(filename)) return null;
  return owner && scope ? path : null;
}

export function galleryPathFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    const ix = parsed.pathname.indexOf(ROOT);
    if (ix < 0) return null;
    const part = parsed.pathname.slice(ix + ROOT.length);
    const prefix = URL_PREFIXES.find(x => part.startsWith(x + "gallery-media/"));
    if (!prefix) return null;
    return safeGalleryStoragePath(decodeURIComponent(part.slice(prefix.length + "gallery-media/".length)));
  } catch { return null; }
}

export type GallerySignedResult = { signedUrl?: string | null; error?: unknown };
export type GallerySigner = (paths: string[], seconds: number) => Promise<{
  data: GallerySignedResult[] | null; error: unknown;
}>;
/** Keep result order stable and fail CLOSED for storage paths that cannot be signed. */
export async function gallerySignedUrls(paths: string[], signer: GallerySigner): Promise<Map<string, string>> {
  const unique=[...new Set(paths.map(p=>safeGalleryStoragePath(p)).filter((p):p is string=>!!p))];
  const map=new Map<string,string>();
  for(let offset=0; offset<unique.length; offset+=60) {
    const group=unique.slice(offset,offset+60);
    try {
      const {data,error}=await signer(group,GALLERY_SIGNED_URL_TTL);
      if(error||!data)continue;
      group.forEach((p,i)=>{
        const u=data[i]?.signedUrl;
        if(typeof u==="string" && /^https:\/\//i.test(u) && !data[i]?.error) map.set(p,u);
      });
    } catch { /* failed authorization never resurrects an unsigned public URL */ }
  }
  return map;
}
