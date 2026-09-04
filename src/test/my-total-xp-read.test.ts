import { describe, expect, it, vi } from "vitest";
import { readMyTotalXp } from "@/lib/xp-total";

describe("readMyTotalXp", () => {
  it("reads the exact scalar returned by the server-side aggregate", async () => {
    const rpc = vi.fn(async () => ({ data: 123_456, error: null }));

    await expect(readMyTotalXp({ rpc })).resolves.toBe(123_456);
    expect(rpc).toHaveBeenCalledWith("get_my_total_xp");
  });

  it("returns zero for a successful empty aggregate", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));

    await expect(readMyTotalXp({ rpc })).resolves.toBe(0);
  });

  it("rejects an aggregate error instead of converting it to zero", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "permission denied" } }));

    await expect(readMyTotalXp({ rpc })).rejects.toThrow("permission denied");
  });
});
