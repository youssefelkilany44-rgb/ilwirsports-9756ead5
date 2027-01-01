/**
 * Duplicate leading locale prefixes (/en-my/en-my, /ms-my/ms-my/store) are
 * crawler/link artefacts listed in Search Console (issue #639). They must
 * collapse with a 301: to the first locale when nothing follows, otherwise to
 * the unprefixed route (locale-prefixed sub-routes answer 404).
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

  it("strips a doubled locale before a path to the unprefixed route", () => {
    expect(collapseDuplicateLocalePrefix("/ms-my/ms-my/store")).toBe("/store");
  });

  it("strips all leading locales and keeps the query string", () => {
    expect(collapseDuplicateLocalePrefix("/ar-sa/en-my/store", "?x=1")).toBe(
      "/store?x=1",
    );
  });

  it("collapses three consecutive locale segments before a path", () => {
    expect(collapseDuplicateLocalePrefix("/en-my/ms-my/ar-sa/sessions")).toBe(
      "/sessions",
    );
  });

  it("leaves single-locale paths alone", () => {
    expect(collapseDuplicateLocalePrefix("/en-my/store")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/en-my")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/ms-my")).toBeNull();
  });

  it("leaves paths without a supported locale alone", () => {
    expect(collapseDuplicateLocalePrefix("/store/ilwir-obsidian-energy")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/xx-yy/xx-yy")).toBeNull();
    expect(collapseDuplicateLocalePrefix("/en-my/en-my-extra")).toBeNull();
  });

  it("handles trailing slashes and case", () => {
    expect(collapseDuplicateLocalePrefix("/ms-my/ms-my/store/")).toBe("/store/");
    expect(collapseDuplicateLocalePrefix("/EN-MY/en-my")).toBe("/en-my");
    expect(collapseDuplicateLocalePrefix("/EN-MY/EN-MY/Store")).toBe("/Store");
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
      "https://ilwirsports.app/store?utm=1",
    );
  });

  it("returns null when nothing needs collapsing", () => {
    expect(
      duplicateLocaleRedirect(fakeRequest("https://ilwirsports.app/en-my")),
    ).toBeNull();
    expect(
      duplicateLocaleRedirect(fakeRequest("https://ilwirsports.app/en-my/store")),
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
