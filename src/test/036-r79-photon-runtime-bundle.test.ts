import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const photon = vi.hoisted(() => ({
  init: Object.assign(vi.fn(async () => undefined), {
    initialized: false,
    promise: null as Promise<void> | null,
  }),
}));

vi.mock("@cf-wasm/photon/others", () => ({ initPhoton: photon.init }));
vi.mock("@cf-wasm/photon/photon.wasm?url", () => ({
  default: "/assets/photon-r79-test.wasm",
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Spec036 R79 — Photon production build boundary", () => {
  it("does not allow Vite to traverse the raw workerd WASM entrypoint", () => {
    const source = readFileSync("src/lib/photon-runtime.server.ts", "utf8");
    expect(source).not.toMatch(/(?:from\s*|import\(\s*)["']@cf-wasm\/photon\/workerd["']/);
    expect(source).toContain('from "@cf-wasm/photon/others"');
    expect(source).toContain('from "@cf-wasm/photon/photon.wasm?url"');
    expect(source).toContain("await initPhoton({ module_or_path: wasmBytes })");
    expect(source).toContain("photonReady = null");
    const otherSource = readFileSync("node_modules/@cf-wasm/photon/dist/others.js", "utf8");
    expect(otherSource).not.toContain("photon_rs_bg.wasm");
  });

  it("initializes exactly once with explicit WASM bytes, including in a Cloudflare Worker", async () => {
    vi.stubGlobal("navigator", { userAgent: "Cloudflare-Workers" });
    vi.stubGlobal("location", { origin: "https://ilwirsports.app" });
    const fetchMock = vi.fn(async (_url: URL) => ({
      ok: true,
      status: 200,
      arrayBuffer: async () => Uint8Array.from([0, 97, 115, 109]).buffer,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const { ensurePhotonRuntime } = await import("../lib/photon-runtime.server");
    await Promise.all([ensurePhotonRuntime(), ensurePhotonRuntime()]);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0][0].toString()).toBe(
      "https://ilwirsports.app/assets/photon-r79-test.wasm",
    );
    expect(photon.init).toHaveBeenCalledOnce();
    expect(photon.init).toHaveBeenCalledWith({
      module_or_path: Uint8Array.from([0, 97, 115, 109]),
    });
  });
});
