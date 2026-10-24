/**
 * 022 / C2-04 — every outbound link the app renders is safe to tap.
 *
 * This scans the shipped source (not the tests) for the link defects that have
 * already reached customers or been caught in review:
 *   R1  an href that is empty, "#", javascript:, or plain http:
 *   R2  a localhost, loopback, 0.0.0.0 or example.* host inside a URL string
 *   R3  target="_blank" without rel="noopener" (or noreferrer) on the same element
 *   R4  a share URL (WhatsApp, X, Facebook, Telegram) whose text is not encoded
 *   R5  a Google Maps link with neither coordinates nor an encoded address
 *   R6  a tel: / wa.me / whatsapp:// number that is not normalised to digits
 *   R7  wa.me in rendered code: WhatsApp chat links go through the whatsapp://
 *       scheme (external-open.ts). wa.me 302s to api.whatsapp.com, which refuses
 *       to frame and dies in the preview iframe.
 *
 * Scope: source text, so each rule is a heuristic with a stated window. The rule
 * text lists what counts. Server tool output for admins (src/lib/mcp/**) is data
 * an assistant reads, never rendered in the app, so R7 does not apply there.
 *
 * Evidence class: SOURCE_READY + LOCAL_TESTED. Not a live link check.
 */
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function shippedSourceFiles(): string[] {
  const out = execSync("git ls-files src", { cwd: ROOT, encoding: "utf8" });
  return out
    .split("\n")
    .filter(Boolean)
    .filter((p) => /\.(ts|tsx)$/.test(p))
    .filter((p) => !p.startsWith("src/test/"))
    .filter((p) => p !== "src/routeTree.gen.ts");
}

/**
 * Removes // and block comments without touching https:// inside strings. Block
 * comments keep their newlines, so reported line numbers stay true to the file.
 */
function codeOnly(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, " "))
    .replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1");
}

type Finding = { file: string; line: number; rule: string; text: string };

/**
 * R2 exceptions. Each is a developer-only origin or parser base, reviewed in C2-04.
 * None is a link a customer taps. A new entry needs the same review.
 */
const R2_ALLOWED: Record<string, string> = {
  "src/integrations/supabase/previewAuthStorage.ts":
    "Lovable preview origin allowlist for the auth A-B-A guard (dev only); the guard file is deliberately not edited",
  "src/lib/dynamic-import-recovery.ts":
    "base for parsing relative URLs when window is undefined; never emitted as a link",
  "src/lib/hitpay-replay.functions.ts":
    "admin-only webhook replay; developer fallback origin when PUBLIC_APP_ORIGIN is unset",
};

function lineOf(src: string, index: number): number {
  return src.slice(0, index).split("\n").length;
}

function windowAround(src: string, index: number, before: number, after: number): string {
  return src.slice(Math.max(0, index - before), index + after);
}

const SHARE_HOSTS = /(wa\.me\/\?text=|api\.whatsapp\.com\/send\?text=|whatsapp:\/\/send\?text=|twitter\.com\/intent\/tweet|x\.com\/intent\/(tweet|post)|t\.me\/share\/url|facebook\.com\/sharer)/;
const MAPS = /google\.com\/maps/;
const NUMBER_LINKS = /(\btel:|wa\.me\/|whatsapp:\/\/send\?phone=)/;
const NORMALISERS = /(replace\(\s*\/\\D\/g|toE164|normali[sz]e|digitsOnly|phoneDigits|E164|e164)/;

function scan(file: string, rawSrc: string): Finding[] {
  const src = codeOnly(rawSrc);
  const findings: Finding[] = [];
  const add = (index: number, rule: string) =>
    findings.push({
      file,
      line: lineOf(src, index),
      rule,
      text: src.split("\n")[lineOf(src, index) - 1]?.trim().slice(0, 140) ?? "",
    });

  // R1 — static href values.
  for (const m of src.matchAll(/href\s*=\s*"([^"]*)"/g)) {
    const value = (m[1] ?? "").trim();
    if (value === "" || value === "#" || /^javascript:/i.test(value) || /^http:\/\//i.test(value)) {
      add(m.index ?? 0, `R1 href="${value}"`);
    }
  }

  // R2 — placeholder or local hosts inside URL strings.
  for (const m of src.matchAll(/https?:\/\/[^\s"'`)<>]*/g)) {
    if (!R2_ALLOWED[file] && /(localhost|127\.0\.0\.1|0\.0\.0\.0|example\.(com|org|net))/i.test(m[0])) {
      add(m.index ?? 0, `R2 ${m[0].slice(0, 60)}`);
    }
  }

  // R3 — target="_blank" needs noopener on the same element (window of 400 chars).
  for (const m of src.matchAll(/target\s*=\s*"_blank"|target:\s*"_blank"/g)) {
    const near = windowAround(src, m.index ?? 0, 300, 400);
    if (!/noopener/.test(near)) add(m.index ?? 0, "R3 target=_blank without noopener");
  }

  // R4 — share URLs must encode their text (same line or the next two).
  for (const m of src.matchAll(new RegExp(SHARE_HOSTS.source, "g"))) {
    const near = windowAround(src, m.index ?? 0, 0, 260);
    if (!/encodeURIComponent|URLSearchParams/.test(near)) add(m.index ?? 0, "R4 share URL not encoded");
  }

  // R5 — maps links need coordinates or an encoded address.
  for (const m of src.matchAll(new RegExp(MAPS.source, "g"))) {
    const near = windowAround(src, m.index ?? 0, 0, 320);
    const hasCoords = /(lat|latitude)[\s\S]{0,40}(lng|longitude)|query=\$\{[^}]*lat/.test(near);
    const hasEncoded = /encodeURIComponent/.test(near);
    if (!hasCoords && !hasEncoded) add(m.index ?? 0, "R5 maps link without coordinates or encoded address");
  }

  // R6 — numbers must be normalised to digits before they reach a link.
  for (const m of src.matchAll(new RegExp(NUMBER_LINKS.source, "g"))) {
    const near = windowAround(src, m.index ?? 0, 360, 200);
    if (!NORMALISERS.test(near)) add(m.index ?? 0, "R6 phone number not normalised to digits");
  }

  // R7 — no wa.me in rendered code.
  for (const m of src.matchAll(/wa\.me/g)) {
    add(m.index ?? 0, "R7 wa.me in rendered code (use whatsapp://)");
  }

  return findings;
}

describe("022 C2-04 — external links in shipped source", () => {
  const files = shippedSourceFiles();

  it("scans a real source tree, not an empty glob", () => {
    expect(files.length).toBeGreaterThan(400);
  });

  it("R1-R7: no empty, unsafe, local, unencoded, unnormalised or unprotected outbound link", () => {
    const findings: Finding[] = [];
    for (const file of files) {
      // Server tool output for admins is data an assistant reads, never rendered in the app.
      if (file.startsWith("src/lib/mcp/")) continue;
      findings.push(...scan(file, readFileSync(`${ROOT}/${file}`, "utf8")));
    }
    const report = findings.map((f) => `${f.file}:${f.line} ${f.rule} :: ${f.text}`).join("\n");
    expect(findings, report).toEqual([]);
  });

  it("NEGATIVE CONTROL: the scanner flags each defect class on a synthetic file", () => {
    const bad = [
      'export const A = () => <a href="">x</a>;',
      'export const B = () => <a href="#">x</a>;',
      'export const C = () => <a href="javascript:void(0)">x</a>;',
      'export const D = () => <a href="http://ilwirsports.app/x">x</a>;',
      'const E = "https://localhost:3000/track";',
      '<a href={u} target="_blank">x</a>;',
      'const F = `https://twitter.com/intent/tweet?text=${msg}`;',
      'const G = `https://www.google.com/maps/search/?api=1&query=${place}`;',
      'const H = `https://wa.me/${phone}`;',
    ];
    const rules = bad.flatMap((src) => scan("synthetic.tsx", src).map((f) => f.rule.split(" ")[0]));
    for (const r of ["R1", "R2", "R3", "R4", "R5", "R6", "R7"]) {
      expect(rules, `rule ${r} must fire`).toContain(r);
    }
  });
});

/**
 * Source pins for two behaviours that need a full route to render. Each names the
 * exact code it pins, so a rename fails loudly instead of passing silently.
 */
describe("022 C2-04 — photo download and share fallbacks", () => {
  it("a failed photo save opens the file in a new tab with a plain message, never raw network text", () => {
    const src = readFileSync(`${ROOT}/src/routes/gallery_.$albumId.tsx`, "utf8");
    const block = src.slice(src.indexOf("const doDownload = async"), src.indexOf("const doDelete = async"));
    expect(block).toMatch(/URL\.createObjectURL\(blob\)/);
    expect(block).toMatch(/window\.open\(item\.url, "_blank", "noopener,noreferrer"\)/);
    expect(block).not.toMatch(/toast\.error\(\(e as Error\)\.message/);
  });

  it("the Dua share uses Web Share, falls back to copy with a toast, and stays silent when the sheet is dismissed", () => {
    const src = readFileSync(`${ROOT}/src/components/deen/DuaSheet.tsx`, "utf8");
    expect(src).toMatch(/AbortError/);
    expect(src).toMatch(/copyTextWithFallback\(text\)/);
    expect(src).toMatch(/toast\.success\("Copied to clipboard"\)/);
  });
});
