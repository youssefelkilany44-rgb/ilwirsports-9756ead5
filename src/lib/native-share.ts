/**
 * native-share — one-tap image+caption share helper.
 *
 * Strategy: SAVE THE PNG FIRST (user always keeps the artwork even if the
 * share is cancelled), THEN open the OS share sheet with the file attached.
 *
 * - Native (Capacitor): writes the PNG to the cache directory then opens the
 *   Capacitor Share plugin with `files: [uri]`. For Instagram Story we
 *   attempt the IG Stories intent first (Android ADD_TO_STORY / iOS
 *   instagram://story-camera) via App.openUrl; if IG isn't installed we
 *   fall back to the share sheet.
 * - Web / PWA: uses Web Share Level 2 (`navigator.share({ files })`) when
 *   available. Always also triggers a download so the user keeps the image
 *   regardless of share outcome, and copies the caption to the clipboard.
 *
 * Capacitor modules are imported dynamically so they never load in the web
 * build's initial bundle.
 */
import { toast } from "sonner";

export type ShareTarget = "whatsapp" | "instagram_story" | "system";

export type ShareImagePayload = {
  blob: Blob;
  filename: string;
  caption: string;
  target: ShareTarget;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => {
      const s = fr.result as string;
      const comma = s.indexOf(",");
      resolve(comma >= 0 ? s.slice(comma + 1) : s);
    };
    fr.readAsDataURL(blob);
  });
}

function triggerDownload(blob: Blob, filename: string) {
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch {
    /* noop */
  }
}

async function copyCaption(caption: string) {
  try {
    await navigator.clipboard.writeText(caption);
  } catch {
    /* clipboard may be blocked */
  }
}

async function isNative(): Promise<boolean> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function nativeShare(payload: ShareImagePayload): Promise<boolean> {
  try {
    const [{ Filesystem, Directory }, { Share }, { App }] = await Promise.all([
      import("@capacitor/filesystem"),
      import("@capacitor/share"),
      import("@capacitor/app"),
    ]);
    const base64 = await blobToBase64(payload.blob);
    const written = await Filesystem.writeFile({
      path: payload.filename,
      data: base64,
      directory: Directory.Cache,
    });

    if (payload.target === "instagram_story") {
      // Try the dedicated IG Stories intent first.
      try {
        // iOS: instagram://library?LocalIdentifier=... requires Photos id, so
        // we go through story-camera which lets the user pick the just-saved
        // background. Android: ADD_TO_STORY intent w/ file uri.
        const ua = navigator.userAgent || "";
        const isAndroid = /Android/i.test(ua);
        if (isAndroid) {
          await App.openUrl({
            url: `intent://share#Intent;package=com.instagram.android;action=com.instagram.share.ADD_TO_STORY;type=image/png;S.source_application=ilwirsports;end`,
          });
        } else {
          await App.openUrl({ url: "instagram://story-camera" });
        }
        await copyCaption(payload.caption);
        return true;
      } catch {
        // fall through to share sheet
      }
    }

    await Share.share({
      title: "ILWIR Player Card",
      text: payload.caption,
      files: [written.uri],
      dialogTitle: payload.target === "whatsapp" ? "Send via WhatsApp" : "Share",
    });
    await copyCaption(payload.caption);
    return true;
  } catch (e: any) {
    if (e?.message?.toLowerCase?.().includes("cancel")) return true;
    console.warn("[native-share] failed", e);
    return false;
  }
}

async function webShare(payload: ShareImagePayload): Promise<boolean> {
  // Web Share Level 2: needs HTTPS + a user gesture.
  try {
    const file = new File([payload.blob], payload.filename, { type: "image/png" });
    const nav = navigator as Navigator & {
      canShare?: (d: ShareData) => boolean;
      share?: (d: ShareData) => Promise<void>;
    };
    if (nav.share && nav.canShare && nav.canShare({ files: [file] })) {
      await nav.share({ files: [file], text: payload.caption, title: "ILWIR" });
      return true;
    }
  } catch (e: any) {
    if (e?.name === "AbortError") return true;
    console.warn("[web-share] failed", e);
  }
  return false;
}

/**
 * Save-first, then share. Always triggers a download as a safety net so the
 * user keeps the PNG even if every share path is blocked.
 */
export async function shareImageWithCaption(payload: ShareImagePayload) {
  // 1) Always save to device first.
  triggerDownload(payload.blob, payload.filename);
  await copyCaption(payload.caption);

  // 2) Try native path on Capacitor, else Web Share Level 2.
  const native = await isNative();
  const ok = native ? await nativeShare(payload) : await webShare(payload);

  if (ok) {
    toast.success(
      payload.target === "instagram_story"
        ? "Saved — open Instagram and post to your story"
        : payload.target === "whatsapp"
          ? "Opening share sheet — pick WhatsApp"
          : "Saved & shared",
      { description: "Caption copied to your clipboard." },
    );
  } else {
    toast.success("Card saved to your device", {
      description:
        payload.target === "instagram_story"
          ? "Open Instagram → New Story → pick this image. Caption copied."
          : "Open WhatsApp → attach the image. Caption copied.",
    });
  }
}
