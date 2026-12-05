import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  classifyDeadSportCity,
  parseDeadSportCityPath,
  resolveDeadSportCity,
} from "@/lib/dead-url-policy";

const probeAllLive = async () => 200;
const probeNothingLive = async () => 404;

describe("dead sport-city URL policy", () => {
  it("parses unprefixed and locale-prefixed sport-city paths and ignores everything else", () => {
    expect(parseDeadSportCityPath("/padel-tokyo")).toMatchObject({ locale: null, sportSlug: "padel", citySlug: "tokyo" });
    expect(parseDeadSportCityPath("/en-my/futsal-kuala-lumpur/")).toMatchObject({
      locale: "en-my",
      sportSlug: "futsal",
      citySlug: "kuala-lumpur",
      unprefixedPath: "/futsal-kuala-lumpur",
    });
    expect(parseDeadSportCityPath("/totally-made-up-path")).toBeNull();
    expect(parseDeadSportCityPath("/sports/football")).toBeNull();
    expect(parseDeadSportCityPath("/admin/futsal-x")).toBeNull();
    expect(parseDeadSportCityPath("/football")).toBeNull();
  });

  it("R1: a city outside Malaysia is 410, never a redirect", async () => {
    for (const path of ["/football-tokyo", "/futsal-london", "/en-my/badminton-osaka", "/tennis-paris"]) {
      const res = await resolveDeadSportCity(path, probeNothingLive);
      expect(res?.status, path).toBe(410);
    }
    expect((await resolveDeadSportCity("/football-tokyo", probeAllLive))?.status).toBe(410);
  });

  it("R2: Malaysian city + live-hub sport is a 301 to the hub, other sports are 410", async () => {
    for (const sport of ["football", "futsal", "basketball", "badminton", "pickleball", "running", "volleyball"]) {
      const res = await resolveDeadSportCity(`/${sport}-ampang`, probeAllLive);
      expect(res?.status, sport).toBe(301);
      expect(res?.headers.get("location")).toBe(`/sports/${sport}`);
    }
    for (const sport of ["tennis", "padel", "golf", "squash", "cricket", "rugby"]) {
      expect((await resolveDeadSportCity(`/${sport}-ampang`, probeAllLive))?.status, sport).toBe(410);
    }
  });

  it("R2: a hub that does not answer 200 is never a redirect target", async () => {
    expect((await resolveDeadSportCity("/futsal-ampang", probeNothingLive))?.status).toBe(410);
  });

  it("R3: a locale-prefixed twin of a served unprefixed page redirects to it", async () => {
    const res = await resolveDeadSportCity("/ms-my/futsal-kuala-lumpur", async (p) => (p === "/futsal-kuala-lumpur" ? 200 : 404));
    expect(res?.status).toBe(301);
    expect(res?.headers.get("location")).toBe("/futsal-kuala-lumpur");
  });

  it("R4: nothing ever redirects to the homepage", async () => {
    for (const path of ["/football-tokyo", "/padel-tokyo", "/futsal-ampang", "/golf-ampang"]) {
      const loc = (await resolveDeadSportCity(path, probeAllLive))?.headers.get("location");
      expect(loc === null || loc !== "/", path).toBe(true);
    }
  });

  it("returns null for non sport-city paths so their 404 stays a 404", async () => {
    expect(await resolveDeadSportCity("/totally-made-up-path", probeAllLive)).toBeNull();
  });

  it("classifies a Malaysian city without hub sport as gone", () => {
    expect(classifyDeadSportCity({ sportSlug: "padel", citySlug: "kuala-lumpur" })).toEqual({ kind: "gone" });
    expect(classifyDeadSportCity({ sportSlug: "futsal", citySlug: "kuala-lumpur" })).toEqual({ kind: "hub", path: "/sports/futsal" });
  });

  it("R5: server.ts only reacts to an already-answered 404 (never to a 200)", () => {
    const src = readFileSync(resolve(__dirname, "../server.ts"), "utf8");
    expect(src).toContain("firstResponse.status === 404");
    expect(src).toContain("resolveDeadSportCity");
  });
});
