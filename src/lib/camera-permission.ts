// Camera permission helper for mobile capture flows.
// Uses getUserMedia to detect denial early and surface a helpful toast.

import { toast } from "sonner";

export async function requestCameraAccess(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
    // getUserMedia unavailable (e.g. older browsers, insecure contexts) — fall through to file input
    return true;
  }

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ video: true });
    // We only needed permission; stop tracks immediately so the camera LED turns off
    stream.getTracks().forEach((t) => t.stop());
    return true;
  } catch (err) {
    const name = (err as Error)?.name || "";
    const isDenied =
      name === "NotAllowedError" ||
      name === "PermissionDeniedError" ||
      name === "NotReadableError" ||
      name === "AbortError";

    if (isDenied) {
      toast.error("Camera access denied", {
        description:
          "Allow camera access in your browser settings to capture photos and videos directly.",
        duration: 5000,
      });
    } else {
      toast.error("Camera unavailable", {
        description:
          (err as Error).message || "Could not open the camera. Try uploading a file instead.",
        duration: 5000,
      });
    }
    return false;
  }
}
