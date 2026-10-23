import {
  createAlbum,
  listAlbums,
  uploadItems,
  type Album,
  type GalleryItem,
} from "@/lib/gallery";
import { REVIEW_I18N } from "@/lib/review-i18n";

export const MAX_REVIEW_PHOTOS = 4;
export const REVIEW_MEMORIES_SAVED_COPY = REVIEW_I18N.en.memoriesSaved;

export type UploadReviewPhotosInput = {
  sessionId: string;
  sessionTitle: string;
  files: File[];
  consentPublic: boolean;
  sport?: string | null;
};

export type UploadReviewPhotosDeps = {
  listAlbums?: typeof listAlbums;
  createAlbum?: typeof createAlbum;
  uploadPhotos?: typeof uploadItems;
};

export async function uploadReviewPhotosToGallery(
  input: UploadReviewPhotosInput,
  deps?: UploadReviewPhotosDeps,
): Promise<{
  albumId: string;
  uploadedCount: number;
  items: GalleryItem[];
  confirmationCopy: string;
}> {
  if (input.files.length > MAX_REVIEW_PHOTOS) {
    throw new Error("too_many_review_photos");
  }

  const listAlbumsFn = deps?.listAlbums ?? listAlbums;
  const createAlbumFn = deps?.createAlbum ?? createAlbum;
  const uploadPhotosFn = deps?.uploadPhotos ?? uploadItems;

  const existingAlbums = await listAlbumsFn();
  const targetVisibility = input.consentPublic ? "public" : "session_only";

  let album: Album | undefined = existingAlbums.find(
    (candidate) =>
      candidate.album_type === "session" &&
      candidate.session_id === input.sessionId &&
      !candidate.deleted_at &&
      !candidate.hidden_at,
  );

  if (!album) {
    album = await createAlbumFn({
      title: input.sessionTitle.trim() || "Session Memories",
      album_type: "session",
      session_id: input.sessionId,
      sport: input.sport ?? null,
      visibility: targetVisibility,
      is_public: input.consentPublic,
    });
  }

  const tags = input.consentPublic ? ["review", "consent_public"] : ["review"];
  const items =
    input.files.length > 0 ? await uploadPhotosFn(album.id, input.files, { tags }) : [];

  return {
    albumId: album.id,
    uploadedCount: items.length,
    items,
    confirmationCopy: REVIEW_MEMORIES_SAVED_COPY,
  };
}

export function filterRecapReviewPhotos<
  T extends {
    id: string;
    url: string;
    tags?: string[];
    hidden_at?: string | null;
    deleted_at?: string | null;
    consent_public?: boolean;
  },
>(items: T[]): T[] {
  return items.filter((item) => {
    if (item.hidden_at || item.deleted_at) return false;
    if (item.consent_public === false) return false;
    return item.consent_public === true || Boolean(item.tags?.includes("consent_public"));
  });
}
