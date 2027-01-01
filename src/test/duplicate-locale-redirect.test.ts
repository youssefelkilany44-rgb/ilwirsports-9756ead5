/**
 * Duplicate leading locale prefixes (/en-my/en-my, /ms-my/ms-my/store) are
 * crawler/link artefacts listed in Search Console (issue #639). They must
 * collapse to the single-locale path with a 301.
 */
import { describe, expect, it } from "vitest";
import {
  collapseDuplicateLocalePrefix,
  duplicateLocaleRedirect,
} from "@/lib/duplicate-locale-redirect";

const fakeRequest = (url: string, method = "GET") =>
  ({ method, url }) as unknown as Request;

describe("collapseDuplicateLocalePrefix", () => {
  it("collapses a doubled locale at the root", () => {
    expect(collapseDuplicateLocalePrefix("/en-my/en-my")).toBe("/en-my");
  });

  it("collapses a doubled locale before a path", () => {
    expect(collapseDuplicateLocalePrefix("/ms-my/ms-my/store")).toBe("/ms-my/store");
  });

  it("keeps the first locale and the query string", () => {
    expect(collapseDuplicateLocalePrefix("/ar-sa/en-my/store", "?x=1")).toBe(
      "/ar-sa/store?x=1",
    );
  });

  it("collapses three consecutive locale segments to the first", () => {
    expect(collapseDuplicateLocalePrefix("/en-my/ms-my/ar-sa/sessions")).toBe(
      "/en-my/sessions",
    );
  });

  it("leaves a single-locale path alone", () => {
    expect(collapseDuplicateLocalePrefix("/en-my/store")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/ms-my")).toBeNull();
  });

  it("leaves paths without a supported locale alone", () => {
    expect(collapseDuplicateLocalePrefix("/store/ilwir-obsidian-energy")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/xx-yy/xx-yy")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/en-my/en-my-extra")).toBeNull();
  });

  it("handles trailing slashes and case", () => {
    expect(collapseDuplicateLocalePrefix("/ms-my/ms-my/store/")).toBe("/ms-my/store/");
    expect(collapseDuplicateLocalePrefix("/EN-MY/en-my")).toBe("/en-my");
  });
});

describe("duplicateLocaleRedirect", () => {
  it("returns a 301 with the collapsed Location", () => {
    const res = duplicateLocaleRedirect(
      fakeRequest("https://ilwirsports.app/ms-my/ms-my/store?utm=1"),
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(301);
    expect(res!.headers.get("location")).toBe(
      "https://ilwirsports.app/ms-my/store?utm=1",
    );
  });

  it("returns null when nothing needs collapsing", () => {
    expect(
      duplicateLocaleRedirect(fakeRequest("https://ilwirsports.app/en-my")),
    ).toBeNull();
  });

  it("ignores non-GET/HEAD methods", () => {
    expect(
      duplicateLocaleRedirect(
        fakeRequest("https://ilwirsports.app/en-my/en-my", "POST"),
      ),
    ).toBeNull();
  });
});
