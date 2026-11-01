import { initPhoton } from "@cf-wasm/photon/others";
import photonWasmUrl from "@cf-wasm/photon/photon.wasm?url";

let photonReady: Promise<void> | null = null;

function isWorkersRuntime(): boolean {
  return typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";
}

/** Initialize Photon once, using the same runtime-specific path as store image processing. */
export async function ensurePhotonRuntime(): Promise<void> {
  if (photonReady) return photonReady;

  if (initPhoton.initialized) {
    photonReady = (initPhoton.promise ?? Promise.resolve()).then(() => undefined);
    return photonReady;
  }

  photonReady = (async () => {
    if (isWorkersRuntime()) {
      await import("@cf-wasm/photon/workerd");
      return;
    }

    const base =
      (globalThis as { location?: { origin?: string } }).location?.origin ??
      process.env.PUBLIC_SITE_URL ??
      "https://ilwirsports.app";
    const response = await fetch(new URL(String(photonWasmUrl), base));
    if (!response.ok) throw new Error(`photon wasm fetch ${response.status}`);
    const wasmBytes = new Uint8Array(await response.arrayBuffer());
    await initPhoton({ module: wasmBytes } as never);
  })().catch((error) => {
    photonReady = null;
    throw error;
  });

  return photonReady;
}
