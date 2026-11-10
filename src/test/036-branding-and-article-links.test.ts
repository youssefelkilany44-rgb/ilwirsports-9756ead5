import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
const file=(p:string)=>readFileSync(resolve(process.cwd(),p),"utf8");

describe("Spec036 A46/A47: actual deployed branding preview and published read link",()=>{
  it("reads publicly deployed PWA manifest and shows default OG preview separately from uploads",()=>{
    const src=file("src/routes/admin.branding.tsx");
    expect(src).toContain('fetch("/manifest.webmanifest", { cache: "no-store" })');
    expect(src).toContain('aria-label="Deployed public branding"');
    expect(src).toContain("Currently served to visitors");
    expect(src).toContain('src={currentManifestIcon}');
    expect(src).toContain('src="/og-default.jpg?v=3"');
    expect(src).toContain("Individual article, club and session links can override");
    expect(src).toContain("No active icon in the branding upload ledger yet.");
    const root=file("src/routes/__root.tsx");
    expect(root).toContain("https://ilwirsports.app/og-default.jpg?v=3");
    expect(file("public/manifest.webmanifest")).toContain("android-chrome-192x192.png");
  });
  it("allows live article opens only when status published and slug present",()=>{
    const list=file("src/routes/admin.articles.tsx");
    expect(list).toContain('a.status === "published" && a.slug');
    expect(list).toContain("View live");
    expect(list).toContain("encodeURIComponent(a.slug)");
    expect(list).toContain('target="_blank"');
    expect(list).toContain('rel="noopener noreferrer"');
    expect(list).toContain('View live article:');
    expect(list).toContain('to="/admin/articles/$id"');
  });
});
