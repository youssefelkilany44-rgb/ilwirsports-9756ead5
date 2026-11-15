import { safeGalleryPath } from "./public-projections";
import type { PublicSessionPhoto } from "@/lib/session-reviews.functions";
export async function readSignedPublicGallery(db: any, sessionId: string): Promise<{ count: number; photos: PublicSessionPhoto[] }> {
  const empty = { count: 0, photos: [] as PublicSessionPhoto[] };
  const session = await db.from("sessions").select("visibility").eq("id", sessionId).maybeSingle();
  if (session.error) throw new Error("public_gallery_unavailable");
  if (session.data?.visibility !== "public") return empty;
  const albums = await db.from("gallery_albums").select("id")
    .eq("session_id", sessionId).eq("is_public", true).eq("visibility", "public")
    .is("hidden_at", null).is("deleted_at", null).is("archived_at", null).limit(100);
  if (albums.error) throw new Error("public_gallery_unavailable");
  const ids = (albums.data ?? []).map((a: { id: string }) => a.id);
  if (!ids.length) return empty;
  const media = await db.from("gallery_items").select("id,album_id,storage_path,is_video,caption")
    .in("album_id", ids).order("created_at", { ascending: false }).limit(12);
  if (media.error) throw new Error("public_gallery_unavailable");
  const photos = await Promise.all((media.data ?? []).map(async (item: any) => {
    if (!ids.includes(item.album_id) || !safeGalleryPath(item.storage_path, item.album_id)) return null;
    const signed = await db.storage.from("gallery-media").createSignedUrl(item.storage_path, 300);
    if (signed.error || !signed.data?.signedUrl) throw new Error("public_gallery_signing_failed");
    return { id: item.id, url: signed.data.signedUrl, is_video: item.is_video === true,
      caption: typeof item.caption === "string" ? item.caption.slice(0, 180) : null };
  }));
  const safe = photos.filter((p): p is PublicSessionPhoto => p !== null);
  return { count: safe.length, photos: safe };
}