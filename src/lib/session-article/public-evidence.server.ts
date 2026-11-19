/**
 * Spec036 R219 — count only explicitly public, valid session photographs.
 * A broken, stale or truncated source read returns unknown (null), not proof.
 * The AI receives only the integer count, never photos, URLs or uploader IDs.
 */
import { safeGalleryPath } from "@/lib/session-review/public-projections";

export type SessionArticleEvidenceDb = { from: (table: string) => any };
const MAX_PUBLIC_ALBUMS = 100;
const MAX_PUBLIC_ITEMS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function countApprovedPublicSessionPhotos(
  db: SessionArticleEvidenceDb,
  sessionId: string,
): Promise<number | null> {
  if (!UUID.test(sessionId)) return null;
  try {
    const albums = await db.from("gallery_albums")
      .select("id", { count: "exact" })
      .eq("session_id", sessionId)
      .eq("is_public", true)
      .eq("visibility", "public")
      .is("hidden_at", null)
      .is("deleted_at", null)
      .is("archived_at", null)
      .limit(MAX_PUBLIC_ALBUMS);
    if (albums.error || !Array.isArray(albums.data) ||
      typeof albums.count !== "number" || albums.count !== albums.data.length) return null;
    if (!albums.data.length) return 0;

    const ids = albums.data.map((row: unknown) => {
      const id = row && typeof row === "object" ? (row as { id?: unknown }).id : null;
      return typeof id === "string" && UUID.test(id) ? id : null;
    }) as Array<string | null>;
    if (ids.some((id) => !id)) return null;
    const validIds = ids as string[];

    // Match the public recap's safeGalleryPath rule. Count only existing
    // non-video files in public albums, not user-submitted URLs or hidden media.
    const media = await db.from("gallery_items")
      .select("album_id,storage_path", { count: "exact" })
      .in("album_id", validIds)
      .eq("is_video", false)
      .limit(MAX_PUBLIC_ITEMS);
    if (media.error || !Array.isArray(media.data) ||
      typeof media.count !== "number" || media.count !== media.data.length) return null;
    return media.data.filter((row: unknown) => {
      if (!row || typeof row !== "object") return false;
      const photo = row as { album_id?: unknown; storage_path?: unknown };
      return typeof photo.album_id === "string" &&
        validIds.includes(photo.album_id) &&
        safeGalleryPath(photo.storage_path, photo.album_id);
    }).length;
  } catch {
    return null;
  }
}
