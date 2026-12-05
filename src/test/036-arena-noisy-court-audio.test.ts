import { describe, expect, it, vi } from "vitest";
import { arenaStandaloneCopy } from "@/lib/i18n/domains/arena-standalone";
import { readFileSync } from "node:fs";

describe("Spec 036 A82 — noisy-court countdown clarity", () => {
  it("uses two bounded midrange tones for 10→1; muted sound remains silent", async () => {
    vi.resetModules();
    const frequencies: number[] = [];
    const starts: number[] = [];
    const stops: number[] = [];
    const param = () => ({ value: 0, setValueAtTime: vi.fn((value: number) => { if (value > 100) frequencies.push(value); }),
      linearRampToValueAtTime: vi.fn() });
    const ac = {
      state: "running", currentTime: 7, destination: {},
      createOscillator: vi.fn(() => ({ type: "", frequency: param(), connect: vi.fn((node: unknown) => node),
        start: vi.fn((at: number) => starts.push(at)), stop: vi.fn((at: number) => stops.push(at)) })),
      createGain: vi.fn(() => ({ gain: param(), connect: vi.fn((node: unknown) => node) })),
      createBiquadFilter: vi.fn(() => ({ type: "", frequency: param(), Q: param(), gain: param(), connect: vi.fn((node: unknown) => node) })),
      createDynamicsCompressor: vi.fn(() => ({ threshold: param(), knee: param(), ratio: param(),
        attack: param(), release: param(), connect: vi.fn((node: unknown) => node) })),
    };
    const old = (window as any).AudioContext;
    (window as any).AudioContext = function () { return ac; };
    try {
      const { fireCountdownBeep } = await import("@/lib/arena-engine");
      fireCountdownBeep(10, 0.85);
      expect(starts).toEqual([7,7]);
      expect(stops).toEqual([7.19,7.19]);
      expect(frequencies).toEqual(expect.arrayContaining([720, 720 * 1.42]));
      expect(ac.createDynamicsCompressor).toHaveBeenCalledTimes(1);

      fireCountdownBeep(1, 0.85);
      expect(starts).toHaveLength(4);
      expect(frequencies).toEqual(expect.arrayContaining([1017, 1017 * 1.42]));
      expect(Math.max(...frequencies.filter(n=>n>700))).toBeLessThan(1500);

      fireCountdownBeep(5, 0);
      expect(starts).toHaveLength(4);
    } finally {
      (window as any).AudioContext = old;
      vi.resetModules();
    }
  });
  it("exposes an explicit 3-blast test, audio hardware reminder and shared sound path", () => {
    const standalone = readFileSync("src/components/arena/StandaloneArenaPage.tsx","utf8");
    const hosted = readFileSync("src/routes/sessions_.$sessionId.arena.tsx","utf8");
    const engine = readFileSync("src/lib/arena-engine.tsx","utf8");
    expect(standalone).toContain('t("asa.buzzer.testFinal")');
    expect(standalone).toContain('t("asa.voice.test")');
    expect(standalone).toContain("!announcer.ready");
    expect(standalone).toContain('t("asa.noisyCourt")');
    expect(arenaStandaloneCopy.en["asa.noisyCourt"]).toContain("external powered speaker");
    expect(standalone).toContain("fireCountdownBeep(left, s.soundOn ? s.volume : 0)");
    expect(hosted).toContain("fireCountdownBeep(s, volume)");
    expect(engine).toContain("fireFullTimeBuzzer");
    expect(engine).not.toContain("fetch(");
  });
});
