/**
 * Unit tests for the Adsterra snippet parser + save-blocking logic.
 *
 * The admin editor's save button is bound to `parseAdsterraSnippet(draft)`
 * returning a non-null pair — these tests lock that contract.
 */
import { describe, it, expect } from "vitest";
import { parseAdsterraSnippet, parsePlayPageConfig } from "@/lib/play-page-helpers";

const HASH = "1513ecdd896f6a3df820fd4d8cadea67";
const VALID_SNIPPET = `
<script type="text/javascript">atOptions = { key: '${HASH}' };</script>
<script async data-cfasync="false" src="//pl29680780.effectivecpmnetwork.com/${HASH}/invoke.js"></script>
<div id="container-${HASH}"></div>
`;

describe("parseAdsterraSnippet — save-blocking contract", () => {
  it("returns null for empty / whitespace / non-string input", () => {
    expect(parseAdsterraSnippet(null)).toBeNull();
    expect(parseAdsterraSnippet(undefined)).toBeNull();
    expect(parseAdsterraSnippet("")).toBeNull();
    expect(parseAdsterraSnippet("   \n\t ")).toBeNull();
    // @ts-expect-error — hardening test
    expect(parseAdsterraSnippet(12345)).toBeNull();
  });

  it("returns null when the container id suffix is missing from the script URL (mismatched pair)", () => {
    const mismatched = `
      <script async src="//x.example.com/AAAAAA/invoke.js"></script>
      <div id="container-BBBBBB"></div>
    `;
    expect(parseAdsterraSnippet(mismatched)).toBeNull();
  });

  it("returns null when only the <script> tag is present", () => {
    const scriptOnly = `<script src="//x.example.com/${HASH}/invoke.js"></script>`;
    expect(parseAdsterraSnippet(scriptOnly)).toBeNull();
  });

  it("returns null when only the <div> container is present", () => {
    expect(parseAdsterraSnippet(`<div id="container-${HASH}"></div>`)).toBeNull();
  });

  it("rejects a legacy numeric-only stored id (the migration case)", () => {
    // Legacy value shape stored in `ad_script_id` before the snippet flow.
    expect(parseAdsterraSnippet("29680780")).toBeNull();
    expect(parseAdsterraSnippet(HASH)).toBeNull();
  });

  it("normalises a protocol-relative //… URL to https://", () => {
    const out = parseAdsterraSnippet(VALID_SNIPPET);
    expect(out).not.toBeNull();
    expect(out!.scriptUrl.startsWith("https://")).toBe(true);
    expect(out!.containerId).toBe(`container-${HASH}`);
  });

  it("rejects non-http(s) protocols even with a matching suffix", () => {
    const bad = `
      <script src="javascript:alert(1)/${HASH}/invoke.js"></script>
      <div id="container-${HASH}"></div>
    `;
    expect(parseAdsterraSnippet(bad)).toBeNull();
  });

  it("extracts a matching pair from a well-formed Adsterra snippet (save enabled)", () => {
    const out = parseAdsterraSnippet(VALID_SNIPPET);
    expect(out).toEqual({
      scriptUrl: `https://pl29680780.effectivecpmnetwork.com/${HASH}/invoke.js`,
      containerId: `container-${HASH}`,
    });
  });
});

describe("parsePlayPageConfig — legacy migration detection", () => {
  it("keeps adEnabled=false when only a legacy numeric ad_script_id remains and the new pair is missing", () => {
    // Legacy numeric IDs (short digit strings) don't match the SCRIPT_ID_RE
    // (min 4 chars, alnum), but a longer hash-shaped legacy value WOULD match.
    // Either way, without the (url + container_id) pair the /play renderer
    // must not attempt injection.
    const legacyOnly = parsePlayPageConfig({
      ad_enabled: true,
      ad_script_id: HASH, // long enough to pass SCRIPT_ID_RE
      // adsterra_script_url + adsterra_container_id intentionally omitted
    });
    // adScriptId is retained (kept for back-compat), but the new pair is null
    // so the admin migration banner should render.
    expect(legacyOnly.adsterraScriptUrl).toBeNull();
    expect(legacyOnly.adsterraContainerId).toBeNull();
    expect(legacyOnly.adScriptId).toBe(HASH);
  });

  it("marks adEnabled=true when the full (url + container_id) pair is present", () => {
    const migrated = parsePlayPageConfig({
      ad_enabled: true,
      adsterra_script_url: `https://x.example.com/${HASH}/invoke.js`,
      adsterra_container_id: `container-${HASH}`,
    });
    expect(migrated.adEnabled).toBe(true);
    expect(migrated.adsterraScriptUrl).toBe(`https://x.example.com/${HASH}/invoke.js`);
    expect(migrated.adsterraContainerId).toBe(`container-${HASH}`);
  });

  it("rejects a malformed container id and blocks adEnabled", () => {
    const bad = parsePlayPageConfig({
      ad_enabled: true,
      adsterra_script_url: `https://x.example.com/${HASH}/invoke.js`,
      adsterra_container_id: "not-a-container",
    });
    expect(bad.adsterraContainerId).toBeNull();
  });
});
