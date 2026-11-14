import { initPhoton } from "@cf-wasm/photon/others";
import photonWasmUrl from "@cf-wasm/photon/photon.wasm?url";

let photonReady: Promise<void> | null = null;

/**
 * Initialize Photon from the emitted WASM asset in every server runtime.
 *
 * Do NOT import @cf-wasm/photon/workerd, even via a conditional dynamic import:
 * Vite follows that branch during its client build and the package's raw .wasm
 * ESM import fails in vite:wasm-fallback. The /others entrypoint takes explicit
 * bytes through initPhoton, avoiding a workerd-only loader while preserving
 * the exact same QR/image decoder on Cloudflare and Node.
 */
export async function ensurePhotonRuntime(): Promise<void> {
  if (photonReady) return photonReady;

  if (initPhoton.initialized) {
    photonReady = (initPhoton.promise ?? Promise.resolve()).then(() => undefined);
    return photonReady;
  }

  photonReady = (async () => {
    const base =
      (globalThis as { location?: { origin?: string } }).location?.origin ??
      process.env.PUBLIC_SITE_URL ??
      "https://ilwirsports.app";
    const response = await fetch(new URL(String(photonWasmUrl), base));
    if (!response.ok) throw new Error(`photon wasm fetch ${response.status}`);
    const wasmBytes = new Uint8Array(await response.arrayBuffer());
    await initPhoton({ module_or_path: wasmBytes });
  })().catch((error) => {
    photonReady = null;
    throw error;
  });

  return photonReady;
}
