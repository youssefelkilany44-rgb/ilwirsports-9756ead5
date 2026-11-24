// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
const track = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analytics", () => ({ track }));
vi.mock("@tanstack/react-router", () => ({ useRouterState: vi.fn() }));
import { logImageLoad } from "@/lib/perf";
afterEach(() => {
  vi.restoreAllMocks();
  track.mockClear();
});
describe("private-safe image telemetry", () => {
  it.each([
    [
      "https://private.example/storage/v1/object/sign/gallery-media/member-private.jpg?token=secret#private-fragment",
      "private_storage",
    ],
    [
      "https://user:secret@cdn.example/private-user-image.jpg?signature=secret#private-fragment",
      "remote",
    ],
    [
      "https://cdn.example/storage/v1/object/public/store-assets/public.jpg?token=secret",
      "public_storage",
    ],
    ["data:image/png;base64,private-content", "other"],
  ])("does not emit any part of resource identifier %s", (url, kind) => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const resources = vi.spyOn(performance, "getEntriesByName").mockReturnValue([]);
    logImageLoad({ url, ms: 25, surface: "store-hero", width: 320 });
    expect(resources).toHaveBeenCalledWith(url);
    expect(track).toHaveBeenCalledWith(
      "perf.image_load",
      expect.objectContaining({ resource_kind: kind, ms: 25 }),
    );
    const payload = track.mock.calls[0][1];
    expect(payload).not.toHaveProperty("url");
    expect(JSON.stringify(payload)).not.toMatch(
      /secret|private-user|member-private|private-fragment|private-content|cdn\.example|private\.example/,
    );
  });
});
