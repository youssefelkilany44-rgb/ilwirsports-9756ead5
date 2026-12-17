// Browser-side gallery helpers. All operations rely on Supabase RLS.
import { supabase } from "@/integrations/supabase/client";
import { currentUserId } from "@/lib/current-user";
import { compressImage } from "@/lib/image-compress";
import { computeFocalPoint } from "@/lib/focal-point";
import { galleryPathFromUrl, gallerySignedUrls, safeGalleryStoragePath } from "@/lib/gallery-signed-media";

const BUCKET = "gallery-media";

export type AlbumType = "session" | "tournament" | "club" | "brotherhood" | "achievement" | "deen";

export type AlbumVisibility =
  | "private"
  | "session_only"
  | "club_only"
  | "public"
  | "followers_only"
  | "invite_only"
  | "link_access"
  | "premium_only";

export type Album = {
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  club_id: string | null;
  session_id: string | null;
  sponsor_id: string | null;
  is_public: boolean;
  visibility: AlbumVisibility;
  album_type: AlbumType;
  sport: string | null;
  cover_seed: string | null;
  created_by: string;
  created_at: string;
  archived_at?: string | null;
  hidden_at?: string | null;
  deleted_at?: string | null;
  purge_after?: string | null;
  item_count?: number;
};

export type GalleryItem = {
  id: string;
  album_id: string;
  url: string;
  caption: string | null;
  is_video: boolean;
  uploader_id: string;
  storage_path: string | null;
  tags: string[];
  width: number | null;
  height: number | null;
  focal_x: number | null;
  focal_y: number | null;
  created_at: string;
};

export type Comment = {
  id: string;
  item_id: string;
  user_id: string;
  body: string;
  created_at: string;
  author?: { display_name: string | null; avatar_url: string | null } | null;
};

/** Sign private-bucket media only after the existing gallery RLS has granted the row.
 * We never return a stale "public" URL for a storage object in a private bucket.
 */
async function signedPathMap(paths: string[]) {
  return gallerySignedUrls(paths, (batch, ttl) =>
    supabase.storage.from(BUCKET).createSignedUrls(batch, ttl));
}
async function withSignedAlbumCovers<T extends Album>(albums: T[]): Promise<T[]> {
  const paths=albums.map(a=>galleryPathFromUrl(a.cover_url)).filter((p):p is string=>!!p);
  const signed=await signedPathMap(paths);
  return albums.map(a=>{
    const path=galleryPathFromUrl(a.cover_url);
    return path ? {...a,cover_url:signed.get(path)??null} : a;
  });
}
async function withSignedItems<T extends GalleryItem>(items:T[]): Promise<T[]> {
  const paths=items.map(i=>safeGalleryStoragePath(i.storage_path,i.album_id)).filter((p):p is string=>!!p);
  const signed=await signedPathMap(paths);
  return items.map(i=>{
    if (!i.storage_path) return i;
    const path=safeGalleryStoragePath(i.storage_path,i.album_id);
    return {...i,url:path ? signed.get(path)??"" : ""};
  });
}

/** Signed links last 10 minutes; open views re-sign what they show before that. */
export const GALLERY_RESIGN_INTERVAL_MS = 8 * 60 * 1000;
export const refreshSignedItems = withSignedItems;
export const refreshSignedAlbumCovers = withSignedAlbumCovers;

export async function listAlbums(): Promise<Album[]> {
  const { data, error } = await supabase
    .from("gallery_albums")
    .select("*")
    .is("deleted_at", null)
    .is("archived_at", null)
    .is("hidden_at", null)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error(error.message);
  return withSignedAlbumCovers((data ?? []) as Album[]);
}

export async function getAlbum(id: string): Promise<Album> {
  const { data, error } = await supabase.from("gallery_albums").select("*").eq("id", id).single();
  if (error) throw new Error(error.message);
  return (await withSignedAlbumCovers([data as Album]))[0];
}

export async function createAlbum(input: {
  title: string;
  description?: string;
  club_id?: string | null;
  session_id?: string | null;
  album_type?: AlbumType;
  sport?: string | null;
  visibility?: AlbumVisibility;
  is_public?: boolean;
  coverFile?: File | null;
}): Promise<Album> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");
  let vis: AlbumVisibility = input.visibility ?? (input.is_public === false ? "private" : "public");
  if (vis === "session_only" && !input.session_id) vis = "private";
  if (vis === "club_only" && !input.club_id) vis = "private";
  const seed = Math.random().toString(36).slice(2, 10);

  let coverUrl: string | null = null;
  if (input.coverFile) {
    const compressed = await compressImage(input.coverFile, {
      maxWidth: 1600,
      maxHeight: 1600,
      quality: 0.85,
    });
    const ext = compressed.type.includes("png") ? "png" : "webp";
    const path = `${userId}/covers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, compressed, {
      contentType: compressed.type || "image/webp",
      cacheControl: "31536000",
      upsert: false,
    });
    if (upErr) throw new Error(upErr.message);
    coverUrl = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  }

  const { data, error } = await supabase
    .from("gallery_albums")
    .insert({
      title: input.title.trim().slice(0, 80),
      description: input.description?.trim().slice(0, 500) ?? null,
      club_id: input.club_id ?? null,
      session_id: input.session_id ?? null,
      album_type: input.album_type ?? "session",
      sport: input.sport?.trim().toLowerCase().slice(0, 32) || null,
      is_public: vis === "public",
      visibility: vis,
      cover_seed: seed,
      cover_url: coverUrl,
      created_by: userId,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return (await withSignedAlbumCovers([data as Album]))[0];
}

export async function setAlbumCoverFromFile(albumId: string, file: File): Promise<string> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");
  const compressed = await compressImage(file, { maxWidth: 1600, maxHeight: 1600, quality: 0.85 });
  const ext = compressed.type.includes("png") ? "png" : "webp";
  const path = `${userId}/covers/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, compressed, {
    contentType: compressed.type || "image/webp",
    cacheControl: "31536000",
    upsert: false,
  });
  if (upErr) throw new Error(upErr.message);
  const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error } = await supabase
    .from("gallery_albums")
    .update({ cover_url: url })
    .eq("id", albumId);
  if (error) throw new Error(error.message);
  const display = await signedPathMap([path]);
  return display.get(path)??"";
}

export async function setAlbumCoverFromUrl(albumId: string, url: string): Promise<void> {
  // Never persist an expiring signed URL or its token as the canonical cover.
  // Keep the unprivileged path reference; client display paths are signed after RLS.
  const path = galleryPathFromUrl(url);
  const storedUrl = path ? supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl : url;
  const { error } = await supabase
    .from("gallery_albums")
    .update({ cover_url: storedUrl })
    .eq("id", albumId);
  if (error) throw new Error(error.message);
}

export async function clearAlbumCover(albumId: string): Promise<void> {
  const seed = Math.random().toString(36).slice(2, 10);
  const { error } = await supabase
    .from("gallery_albums")
    .update({ cover_url: null, cover_seed: seed })
    .eq("id", albumId);
  if (error) throw new Error(error.message);
}

export async function deleteAlbum(id: string) {
  // Hard delete — kept for admin paths. Prefer softDeleteAlbum for users.
  const { error } = await supabase.from("gallery_albums").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function softDeleteAlbum(id: string) {
  const { error } = await supabase.rpc("soft_delete_album", { _album_id: id });
  if (error) throw new Error(error.message);
}

export async function restoreAlbum(id: string) {
  const { error } = await supabase.rpc("restore_album", { _album_id: id });
  if (error) throw new Error(error.message);
}

/** Permanently delete an album and its rows (RLS enforces ownership). */
export async function purgeAlbum(id: string) {
  // Best-effort: remove storage objects associated with this album.
  try {
    const { data: rows } = await supabase
      .from("gallery_items")
      .select("storage_path")
      .eq("album_id", id);
    const paths = (rows ?? []).map((r) => r.storage_path).filter(Boolean) as string[];
    if (paths.length) {
      await supabase.storage
        .from(BUCKET)
        .remove(paths)
        .catch(() => {});
    }
  } catch {
    /* non-fatal */
  }
  const { error } = await supabase.from("gallery_albums").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateAlbum(
  id: string,
  patch: Partial<Pick<Album, "title" | "description" | "sport" | "album_type">>,
): Promise<void> {
  const next: {
    title?: string;
    description?: string | null;
    sport?: string | null;
    album_type?: AlbumType;
  } = {};
  if (patch.title !== undefined) next.title = patch.title.trim().slice(0, 80);
  if (patch.description !== undefined)
    next.description = patch.description?.trim().slice(0, 500) ?? null;
  if (patch.sport !== undefined)
    next.sport = patch.sport?.trim().toLowerCase().slice(0, 32) || null;
  if (patch.album_type !== undefined) next.album_type = patch.album_type;
  if (Object.keys(next).length === 0) return;
  const { error } = await supabase.from("gallery_albums").update(next).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function setAlbumVisibility(id: string, visibility: AlbumVisibility): Promise<void> {
  const { error } = await supabase
    .from("gallery_albums")
    .update({ visibility, is_public: visibility === "public" })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function archiveAlbum(id: string, archived: boolean): Promise<void> {
  const { error } = await supabase
    .from("gallery_albums")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export async function hideAlbum(id: string, hidden: boolean): Promise<void> {
  const { error } = await supabase
    .from("gallery_albums")
    .update({ hidden_at: hidden ? new Date().toISOString() : null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

export type AlbumLifecycleScope = "active" | "archived" | "hidden" | "deleted";

export async function listAlbumsByScope(scope: AlbumLifecycleScope): Promise<Album[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  let q = supabase
    .from("gallery_albums")
    .select("*")
    .eq("created_by", userId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (scope === "active") {
    q = q.is("archived_at", null).is("hidden_at", null).is("deleted_at", null);
  } else if (scope === "archived") {
    q = q.not("archived_at", "is", null).is("deleted_at", null);
  } else if (scope === "hidden") {
    q = q.not("hidden_at", "is", null).is("deleted_at", null);
  } else if (scope === "deleted") {
    q = q.not("deleted_at", "is", null);
  }
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return withSignedAlbumCovers((data ?? []) as Album[]);
}

export type AlbumSort = "recent" | "oldest" | "title_asc" | "title_desc";

/**
 * Cursor-paginated scoped list. Cursor is the ISO `created_at` of the last row
 * (for recent/oldest sorts) or the last `title` (for title sorts). Stable enough
 * for client-side infinite scroll and avoids the 1000-row default Supabase limit.
 */
export async function listAlbumsByScopePage(opts: {
  scope: AlbumLifecycleScope;
  sort?: AlbumSort;
  limit?: number;
  cursor?: string | null;
}): Promise<{ items: Album[]; nextCursor: string | null }> {
  const { scope, sort = "recent", limit = 24, cursor = null } = opts;
  const userId = await currentUserId();
  if (!userId) return { items: [], nextCursor: null };

  let q = supabase
    .from("gallery_albums")
    .select("*")
    .eq("created_by", userId)
    .limit(limit + 1);

  if (scope === "active")
    q = q.is("archived_at", null).is("hidden_at", null).is("deleted_at", null);
  else if (scope === "archived") q = q.not("archived_at", "is", null).is("deleted_at", null);
  else if (scope === "hidden") q = q.not("hidden_at", "is", null).is("deleted_at", null);
  else if (scope === "deleted") q = q.not("deleted_at", "is", null);

  if (sort === "recent") {
    q = q.order("created_at", { ascending: false });
    if (cursor) q = q.lt("created_at", cursor);
  } else if (sort === "oldest") {
    q = q.order("created_at", { ascending: true });
    if (cursor) q = q.gt("created_at", cursor);
  } else if (sort === "title_asc") {
    q = q.order("title", { ascending: true });
    if (cursor) q = q.gt("title", cursor);
  } else if (sort === "title_desc") {
    q = q.order("title", { ascending: false });
    if (cursor) q = q.lt("title", cursor);
  }

  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Album[];
  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  const last = items[items.length - 1];
  const nextCursor =
    hasMore && last ? (sort.startsWith("title") ? last.title : last.created_at) : null;
  return { items: await withSignedAlbumCovers(items), nextCursor };
}

/** Bulk restore soft-deleted albums (owner-scoped via the RPC). */
export async function bulkRestoreAlbums(ids: string[]): Promise<void> {
  for (const id of ids) {
    const { error } = await supabase.rpc("restore_album", { _album_id: id });
    if (error) throw new Error(error.message);
  }
}

/** Bulk permanently delete albums. Best-effort storage cleanup, then delete rows. */
export async function bulkPurgeAlbums(ids: string[]): Promise<void> {
  if (!ids.length) return;
  try {
    const { data: rows } = await supabase
      .from("gallery_items")
      .select("storage_path")
      .in("album_id", ids);
    const paths = (rows ?? []).map((r) => r.storage_path).filter(Boolean) as string[];
    if (paths.length)
      await supabase.storage
        .from(BUCKET)
        .remove(paths)
        .catch(() => {});
  } catch {
    /* non-fatal */
  }
  const { error } = await supabase.from("gallery_albums").delete().in("id", ids);
  if (error) throw new Error(error.message);
}

export type MyReport = {
  id: string;
  target_type: string;
  target_id: string;
  reason: string;
  details: string | null;
  status: "open" | "reviewing" | "resolved" | "dismissed";
  resolution_note: string | null;
  created_at: string;
  updated_at: string;
};

/** List the current user's submitted reports (RLS already restricts to reporter). */
export async function listMyReports(status?: MyReport["status"]): Promise<MyReport[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  let q = supabase
    .from("reports")
    .select("id,target_type,target_id,reason,details,status,resolution_note,created_at,updated_at")
    .eq("reporter_id", userId)
    .order("created_at", { ascending: false })
    .limit(100);
  if (status) q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as MyReport[];
}

export async function getAlbumMediaCount(albumId: string): Promise<number> {
  const { count, error } = await supabase
    .from("gallery_items")
    .select("id", { count: "exact", head: true })
    .eq("album_id", albumId);
  if (error) return 0;
  return count ?? 0;
}

export type LinkOption = { id: string; label: string; sport?: string | null };

export async function listMyRecentSessions(): Promise<LinkOption[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  const { data, error } = await supabase
    .from("sessions")
    .select("id, title, start_at, host_id")
    .eq("host_id", userId)
    .order("start_at", { ascending: false })
    .limit(20);
  if (error) return [];
  return (data ?? []).map((s) => ({
    id: s.id,
    label: s.title,
  }));
}

export async function listMyClubs(): Promise<LinkOption[]> {
  const userId = await currentUserId();
  if (!userId) return [];
  const { data, error } = await supabase
    .from("club_members")
    .select("club_id, clubs(id, name)")
    .eq("user_id", userId)
    .limit(30);
  if (error) return [];
  type Row = { clubs: { id: string; name: string } | null };
  return ((data ?? []) as Row[])
    .filter((r) => r.clubs)
    .map((r) => ({ id: r.clubs!.id, label: r.clubs!.name }));
}

export type AlbumLinkContext = {
  session: { id: string; title: string } | null;
  club: { id: string; name: string } | null;
};

export async function getAlbumLinkContext(
  album: Pick<Album, "session_id" | "club_id">,
): Promise<AlbumLinkContext> {
  const [sess, club] = await Promise.all([
    album.session_id
      ? supabase.from("sessions").select("id, title").eq("id", album.session_id).maybeSingle()
      : Promise.resolve({ data: null } as { data: null }),
    album.club_id
      ? supabase.from("clubs").select("id, name").eq("id", album.club_id).maybeSingle()
      : Promise.resolve({ data: null } as { data: null }),
  ]);
  return {
    session: (sess as { data: { id: string; title: string } | null }).data ?? null,
    club: (club as { data: { id: string; name: string } | null }).data ?? null,
  };
}

export type MemorySuggestion = {
  session: { id: string; title: string; start_at: string | null; club_id: string | null } | null;
  sport: string | null;
  suggestedTitle: string;
  atmosphere: "victory" | "brotherhood" | "grind" | "deen" | "moment";
};

/**
 * Build a contextual memory-vault prefill for a freshly finished session.
 * Picks an atmosphere theme based on time-of-day so the suggested title
 * feels emotional, not templated.
 */
export async function getSessionMemorySuggestion(sessionId: string): Promise<MemorySuggestion> {
  const { data: s } = await supabase
    .from("sessions")
    .select("id, title, start_at, end_at, club_id, sport_id, sports(name)")
    .eq("id", sessionId)
    .maybeSingle();
  if (!s) return { session: null, sport: null, suggestedTitle: "", atmosphere: "moment" };
  type SportJoin = { sports: { name: string } | null };
  const sport = ((s as unknown as SportJoin).sports?.name ?? null)?.toLowerCase() ?? null;
  const ref = s.end_at ?? s.start_at;
  const hour = ref ? new Date(ref).getHours() : 12;
  let atmosphere: MemorySuggestion["atmosphere"] = "moment";
  let prefix = "Moments from";
  if (hour < 7) {
    atmosphere = "deen";
    prefix = "Fajr energy —";
  } else if (hour < 12) {
    atmosphere = "grind";
    prefix = "Morning grind —";
  } else if (hour < 17) {
    atmosphere = "brotherhood";
    prefix = "Brotherhood on the pitch —";
  } else if (hour < 21) {
    atmosphere = "victory";
    prefix = "Golden hour win —";
  } else {
    atmosphere = "victory";
    prefix = "Floodlit memories —";
  }
  return {
    session: {
      id: s.id,
      title: s.title,
      start_at: s.start_at ?? null,
      club_id: s.club_id ?? null,
    },
    sport,
    suggestedTitle: `${prefix} ${s.title}`.slice(0, 80),
    atmosphere,
  };
}

export async function listItems(albumId: string): Promise<GalleryItem[]> {
  const { data, error } = await supabase
    .from("gallery_items")
    .select("*")
    .eq("album_id", albumId)
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw new Error(error.message);
  return withSignedItems((data ?? []) as GalleryItem[]);
}

async function getImageDimensions(file: File): Promise<{ width: number; height: number } | null> {
  try {
    if (typeof createImageBitmap === "function") {
      const bmp = await createImageBitmap(file);
      const out = { width: bmp.width, height: bmp.height };
      bmp.close?.();
      return out;
    }
  } catch {}
  return null;
}

export async function uploadItems(
  albumId: string,
  files: File[],
  opts?: { caption?: string; tags?: string[]; onProgress?: (done: number, total: number) => void },
): Promise<GalleryItem[]> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");

  const out: GalleryItem[] = [];
  let done = 0;
  for (const raw of files) {
    if (!raw.type.startsWith("image/") && !["video/mp4", "video/webm", "video/quicktime"].includes(raw.type))
      throw new Error("Choose an image or a supported video (MP4, WebM or MOV).");
    if (!raw.size) throw new Error("The selected file is empty.");
    const isVideo = raw.type.startsWith("video/");
    const file = isVideo
      ? raw
      : await compressImage(raw, { maxWidth: 1920, maxHeight: 1920, quality: 0.84 });
    const dims = isVideo ? null : await getImageDimensions(file);
    const focal = isVideo ? null : await computeFocalPoint(file).catch(() => null);

    const ext = file.name.includes(".") ? file.name.split(".").pop() : isVideo ? "mp4" : "webp";
    const safeName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const path = `${userId}/${albumId}/${safeName}`;

    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
      contentType: file.type || (isVideo ? "video/mp4" : "image/webp"),
      cacheControl: "31536000",
      upsert: false,
    });
    if (upErr) throw new Error(upErr.message);

    const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);

    const { data: item, error } = await supabase
      .from("gallery_items")
      .insert({
        album_id: albumId,
        url: pub.publicUrl,
        storage_path: path,
        caption: opts?.caption?.trim() || null,
        tags: opts?.tags ?? [],
        is_video: isVideo,
        width: dims?.width ?? null,
        height: dims?.height ?? null,
        focal_x: focal?.x ?? null,
        focal_y: focal?.y ?? null,
        uploader_id: userId,
      })
      .select("*")
      .single();
    if (error || !item) {
      const cleanup = await supabase.storage.from(BUCKET).remove([path]);
      if (cleanup.error) console.warn("[gallery] failed upload cleanup");
      throw new Error(error?.message || "The media could not be saved.");
    }
    out.push(item as GalleryItem);
    done++;
    opts?.onProgress?.(done, files.length);
  }

  // Set cover if missing.
  if (out.length) {
    const { data: alb } = await supabase
      .from("gallery_albums")
      .select("cover_url")
      .eq("id", albumId)
      .maybeSingle();
    if (!alb?.cover_url) {
      const firstImg = out.find((i) => !i.is_video) ?? out[0];
      const cover = await supabase.from("gallery_albums").update({ cover_url: firstImg.url }).eq("id", albumId);
      if (cover.error) throw new Error("Media uploaded, but the album cover could not be saved.");
    }
  }

  return withSignedItems(out);
}

export async function deleteItem(item: GalleryItem) {
  if (item.storage_path) {
    await supabase.storage
      .from(BUCKET)
      .remove([item.storage_path])
      .catch(() => {});
  }
  const { error } = await supabase.from("gallery_items").delete().eq("id", item.id);
  if (error) throw new Error(error.message);
}

export async function updateItemTags(itemId: string, tags: string[]) {
  const clean = Array.from(
    new Set(
      tags
        .map((t) =>
          t
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_-]/g, "-")
            .slice(0, 24),
        )
        .filter(Boolean),
    ),
  ).slice(0, 12);
  const { error } = await supabase.from("gallery_items").update({ tags: clean }).eq("id", itemId);
  if (error) throw new Error(error.message);
  return clean;
}

/** Update a media item's caption. RLS limits to uploader / album owner / admin. */
export async function updateItemCaption(itemId: string, caption: string): Promise<string | null> {
  const next = caption.trim().slice(0, 500) || null;
  const { error } = await supabase.from("gallery_items").update({ caption: next }).eq("id", itemId);
  if (error) throw new Error(error.message);
  return next;
}

export type MediaReportReason =
  | "inappropriate"
  | "harassment"
  | "copyright"
  | "fake"
  | "spam"
  | "other";

/** File a moderation report against a gallery media item. */
export async function reportItem(
  itemId: string,
  reason: MediaReportReason,
  details?: string,
): Promise<void> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");
  const { error } = await supabase.from("reports").insert({
    reporter_id: userId,
    target_type: "gallery_item",
    target_id: itemId,
    reason,
    details: details?.trim().slice(0, 1000) || null,
  });
  if (error) throw new Error(error.message);
}

export async function listComments(itemId: string): Promise<Comment[]> {
  const { data, error } = await supabase
    .from("gallery_comments")
    .select("*")
    .eq("item_id", itemId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as Comment[];
  const ids = Array.from(new Set(rows.map((r) => r.user_id)));
  if (!ids.length) return rows;
  const { data: profs } = await supabase
    .from("profiles")
    .select("id, display_name, avatar_url")
    .in("id", ids);
  const map = new Map(
    (profs ?? []).map((p) => [p.id, { display_name: p.display_name, avatar_url: p.avatar_url }]),
  );
  return rows.map((r) => ({ ...r, author: map.get(r.user_id) ?? null }));
}

export async function addComment(itemId: string, body: string): Promise<Comment> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");
  const trimmed = body.trim().slice(0, 500);
  if (!trimmed) throw new Error("Empty comment");
  const { data, error } = await supabase
    .from("gallery_comments")
    .insert({ item_id: itemId, user_id: userId, body: trimmed })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as Comment;
}

export async function deleteComment(id: string) {
  const { error } = await supabase.from("gallery_comments").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function getLikeState(itemId: string): Promise<{ count: number; liked: boolean }> {
  const userId = await currentUserId();
  const [{ count }, mine] = await Promise.all([
    supabase
      .from("gallery_likes")
      .select("id", { count: "exact", head: true })
      .eq("item_id", itemId),
    userId
      ? supabase
          .from("gallery_likes")
          .select("id")
          .eq("item_id", itemId)
          .eq("user_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null } as { data: null }),
  ]);
  return { count: count ?? 0, liked: Boolean((mine as { data: unknown }).data) };
}

export async function toggleLike(itemId: string): Promise<boolean> {
  const userId = await currentUserId();
  if (!userId) throw new Error("Sign in required");
  const { data: existing } = await supabase
    .from("gallery_likes")
    .select("id")
    .eq("item_id", itemId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing) {
    await supabase.from("gallery_likes").delete().eq("id", existing.id);
    return false;
  }
  await supabase.from("gallery_likes").insert({ item_id: itemId, user_id: userId });
  return true;
}
