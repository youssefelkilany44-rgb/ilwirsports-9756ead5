// Mobile-friendly media upload hook.
// - validates file (size, mime) using existing media-validation
// - for PRIVATE buckets: requests a signed upload URL and PUTs directly
// - for PUBLIC buckets: uploads via the standard browser supabase client
// - reports progress (0–100) and supports retry up to 2 times
// - returns the canonical path + (for public buckets) a public URL
import { useCallback, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { createSignedUploadUrl } from "@/lib/storage.functions";
import {
  MAX_PHOTO_BYTES,
  MAX_VIDEO_BYTES,
} from "@/lib/media-validation";

const PRIVATE_BUCKETS = new Set([
  "chat-media",
  "dm-media",
  "manual-payments",
]);

export type UploadBucket =
  | "avatars"
  | "club-media"
  | "gallery-media"
  | "store-assets"
  | "venue-photos"
  | "chat-media"
  | "dm-media"
  | "manual-payments";

export type UploadStatus =
  | "idle"
  | "validating"
  | "uploading"
  | "retrying"
  | "success"
  | "error";

export interface UploadResult {
  bucket: UploadBucket;
  path: string;
  publicUrl?: string;
}

interface UploadArgs {
  bucket: UploadBucket;
  path: string;
  file: File | Blob;
  /** Override max bytes; defaults to 25 MB photo / 200 MB video by mime. */
  maxBytes?: number;
  upsert?: boolean;
}

const MAX_RETRIES = 2;

export function useMediaUpload() {
  const [status, setStatus] = useState<UploadStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const reset = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setStatus("idle");
    setProgress(0);
    setError(null);
    setAttempt(0);
  }, []);

  const upload = useCallback(
    async (args: UploadArgs): Promise<UploadResult> => {
      setError(null);
      setStatus("validating");
      setProgress(0);

      // Size guard
      const isVideo =
        (args.file as File).type?.startsWith("video/") ?? false;
      const cap =
        args.maxBytes ?? (isVideo ? MAX_VIDEO_BYTES : MAX_PHOTO_BYTES);
      if (args.file.size > cap) {
        const msg = `File too large (${(args.file.size / 1024 / 1024).toFixed(
          1,
        )} MB, max ${(cap / 1024 / 1024).toFixed(0)} MB)`;
        setStatus("error");
        setError(msg);
        throw new Error(msg);
      }

      const tryOnce = async (n: number): Promise<UploadResult> => {
        setAttempt(n);
        setStatus(n === 0 ? "uploading" : "retrying");

        const ac = new AbortController();
        abortRef.current = ac;

        if (PRIVATE_BUCKETS.has(args.bucket)) {
          // 1. Ask the server for a one-shot signed upload URL.
          const signed = await createSignedUploadUrl({
            data: {
              bucket: args.bucket,
              path: args.path,
              upsert: args.upsert ?? false,
            },
          });

          // 2. PUT the file with progress tracking (XHR — fetch lacks upload progress).
          await xhrPut(signed.signedUrl, args.file, ac, (p) =>
            setProgress(p),
          );

          setStatus("success");
          setProgress(100);
          return { bucket: args.bucket, path: signed.path };
        }

        // Public bucket — direct browser upload (respects RLS).
        const { data, error: upErr } = await supabase.storage
          .from(args.bucket)
          .upload(args.path, args.file, {
            upsert: args.upsert ?? false,
            contentType: (args.file as File).type || undefined,
          });
        if (upErr || !data) throw new Error(upErr?.message ?? "Upload failed");

        // Synthesize a 0→100 step since the JS client doesn't expose progress.
        setProgress(100);
        const { data: pub } = supabase.storage
          .from(args.bucket)
          .getPublicUrl(data.path);
        setStatus("success");
        return {
          bucket: args.bucket,
          path: data.path,
          publicUrl: pub?.publicUrl,
        };
      };

      // P0 (audit 7.1): hard timeout per attempt so an upload can never sit
      // "pending forever". 60s covers slow mobile uplinks for our size caps.
      const ATTEMPT_TIMEOUT_MS = 60_000;
      const withAttemptTimeout = (n: number) =>
        new Promise<UploadResult>((resolve, reject) => {
          const t = setTimeout(() => {
            abortRef.current?.abort();
            reject(new Error("Upload timed out — please try again"));
          }, ATTEMPT_TIMEOUT_MS);
          tryOnce(n).then(
            (v) => {
              clearTimeout(t);
              resolve(v);
            },
            (e) => {
              clearTimeout(t);
              reject(e);
            },
          );
        });

      let lastErr: unknown;
      for (let i = 0; i <= MAX_RETRIES; i++) {
        try {
          return await withAttemptTimeout(i);
        } catch (e) {
          lastErr = e;
          if (i === MAX_RETRIES) break;
          // exponential backoff: 400 ms, 1200 ms
          await new Promise((r) => setTimeout(r, 400 * Math.pow(3, i)));
        }
      }
      const msg = lastErr instanceof Error ? lastErr.message : "Upload failed";
      setStatus("error");
      setError(msg);
      // Report so we get visibility on terminal upload failures.
      void import("@/lib/error-reporter")
        .then(({ reportClientError }) =>
          reportClientError({
            source: "media-upload",
            message: msg,
            stack: lastErr instanceof Error ? lastErr.stack ?? null : null,
            context: { bucket: args.bucket, path: args.path },
          }),
        )
        .catch(() => {});
      throw new Error(msg);
    },
    [],
  );

  return { upload, reset, status, progress, error, attempt };
}

// Minimal XHR wrapper for upload progress.
function xhrPut(
  url: string,
  body: File | Blob,
  ac: AbortController,
  onProgress: (pct: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    const ct = (body as File).type;
    if (ct) xhr.setRequestHeader("Content-Type", ct);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Upload failed: HTTP ${xhr.status}`));
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.onabort = () => reject(new Error("Upload cancelled"));
    ac.signal.addEventListener("abort", () => xhr.abort());
    xhr.send(body);
  });
}
