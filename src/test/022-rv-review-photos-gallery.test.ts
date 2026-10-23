import { describe, expect, it, vi } from "vitest";
import {
  MAX_REVIEW_PHOTOS,
  REVIEW_MEMORIES_SAVED_COPY,
  filterRecapReviewPhotos,
  uploadReviewPhotosToGallery,
} from "@/lib/review-photos";
import type { Album, GalleryItem } from "@/lib/gallery";

function makeFile(name: string): File {
  return new File(["photo-bytes"], name, { type: "image/jpeg" });
}

describe("T182 review photos -> Gallery & recap consent filtering", () => {
  it("creates a session-linked album when none exists and returns the Memories confirmation copy", async () => {
    const listAlbums = vi.fn().mockResolvedValue([] as Album[]);
    const createdAlbum = {
      id: "album-session-182",
      title: "Friday Night Futsal",
      album_type: "session",
      session_id: "session-182",
      visibility: "public",
      is_public: true,
    } as unknown as Album;
    const createAlbum = vi.fn().mockResolvedValue(createdAlbum);
    const uploadedItems = [
      { id: "item-1", album_id: "album-session-182", url: "https://cdn.example/1.webp", tags: ["review", "consent_public"] },
      { id: "item-2", album_id: "album-session-182", url: "https://cdn.example/2.webp", tags: ["review", "consent_public"] },
    ] as unknown as GalleryItem[];
    const uploadPhotos = vi.fn().mockResolvedValue(uploadedItems);

    const files = [makeFile("one.jpg"), makeFile("two.jpg")];
    const result = await uploadReviewPhotosToGallery(
      {
        sessionId: "session-182",
        sessionTitle: "Friday Night Futsal",
        files,
        consentPublic: true,
        sport: "futsal",
      },
      { listAlbums, createAlbum, uploadPhotos },
    );

    expect(createAlbum).toHaveBeenCalledWith({
      title: "Friday Night Futsal",
      album_type: "session",
      session_id: "session-182",
      sport: "futsal",
      visibility: "public",
      is_public: true,
    });
    expect(uploadPhotos).toHaveBeenCalledWith("album-session-182", files, {
      tags: ["review", "consent_public"],
    });
    expect(result).toEqual({
      albumId: "album-session-182",
      uploadedCount: 2,
      items: uploadedItems,
      confirmationCopy: "Saved to your Memories — view anytime in Profile → Gallery.",
    });
    expect(REVIEW_MEMORIES_SAVED_COPY).toBe(
      "Saved to your Memories — view anytime in Profile → Gallery.",
    );
  });

  it("reuses an existing active session album and keeps non-consented uploads session_only without consent_public tag", async () => {
    const existingAlbum = {
      id: "album-existing-182",
      title: "Saturday Badminton",
      album_type: "session",
      session_id: "session-182-b",
      visibility: "session_only",
      is_public: false,
      deleted_at: null,
      hidden_at: null,
    } as unknown as Album;
    const listAlbums = vi.fn().mockResolvedValue([existingAlbum]);
    const createAlbum = vi.fn();
    const uploadPhotos = vi.fn().mockResolvedValue([
      { id: "item-private-1", album_id: "album-existing-182", url: "https://cdn.example/p1.webp", tags: ["review"] },
    ] as unknown as GalleryItem[]);

    const result = await uploadReviewPhotosToGallery(
      {
        sessionId: "session-182-b",
        sessionTitle: "Saturday Badminton",
        files: [makeFile("court.jpg")],
        consentPublic: false,
      },
      { listAlbums, createAlbum, uploadPhotos },
    );

    expect(createAlbum).not.toHaveBeenCalled();
    expect(uploadPhotos).toHaveBeenCalledWith(
      "album-existing-182",
      expect.any(Array),
      { tags: ["review"] },
    );
    expect(result.albumId).toBe("album-existing-182");
    expect(result.uploadedCount).toBe(1);
  });

  it("enforces MAX_REVIEW_PHOTOS = 4 and throws too_many_review_photos when more than 4 files are given", async () => {
    expect(MAX_REVIEW_PHOTOS).toBe(4);
    const fiveFiles = [
      makeFile("1.jpg"),
      makeFile("2.jpg"),
      makeFile("3.jpg"),
      makeFile("4.jpg"),
      makeFile("5.jpg"),
    ];

    await expect(
      uploadReviewPhotosToGallery({
        sessionId: "session-182",
        sessionTitle: "Test",
        files: fiveFiles,
        consentPublic: true,
      }),
    ).rejects.toThrow("too_many_review_photos");
  });

  it("filterRecapReviewPhotos keeps only consented photos and excludes staff-hidden or deleted photos", () => {
    const photos = [
      { id: "consented-tag", url: "https://cdn.example/1.webp", tags: ["review", "consent_public"] },
      { id: "consented-flag", url: "https://cdn.example/2.webp", consent_public: true },
      { id: "unconsented", url: "https://cdn.example/3.webp", tags: ["review"] },
      {
        id: "staff-hidden",
        url: "https://cdn.example/4.webp",
        tags: ["review", "consent_public"],
        hidden_at: "2026-10-23T10:00:00Z",
      },
      {
        id: "staff-deleted",
        url: "https://cdn.example/5.webp",
        consent_public: true,
        deleted_at: "2026-10-23T10:05:00Z",
      },
    ];

    const visible = filterRecapReviewPhotos(photos);
    expect(visible.map((p) => p.id)).toEqual(["consented-tag", "consented-flag"]);
  });
});
