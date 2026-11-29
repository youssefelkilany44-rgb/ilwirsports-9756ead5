// @vitest-environment happy-dom
import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useApp } from "@/lib/store";
import { evaluateGeoAeoReadiness } from "@/lib/article-skill-registry";

const ROOT = resolve(process.cwd());
const read = (rel: string) => readFileSync(resolve(ROOT, rel), "utf8");

describe("R147 Playbook Inline Finale, Barakah DOM Sync, Admin Payments Hub & GEO/AEO Gates", () => {
  beforeEach(() => {
    useApp.setState({ barakah: false, barakahOrigin: null });
    document.documentElement.removeAttribute("data-barakah");
  });

  it("renders Playbook finale inline inside <main> without trapping users in CompletionScene portal", () => {
    const playbook = read("src/routes/membership.playbook.tsx");
    expect(playbook).toContain('data-testid="playbook-inline-finale"');
    expect(playbook).toContain("Review checklist");
    expect(playbook).not.toContain("<CompletionScene");
  });

  it("syncs html[data-barakah] automatically when Barakah mode toggles", () => {
    useApp.getState().toggleBarakah({ x: 300, y: 24 });
    expect(document.documentElement.getAttribute("data-barakah")).toBe("on");
    useApp.getState().setBarakah(false);
    expect(document.documentElement.getAttribute("data-barakah")).toBe("off");
  });

  it("exposes PaymentCommandCenter in /admin/payments Environment & 5x3 Matrix tab", () => {
    const adminPayments = read("src/routes/admin.payments.tsx");
    expect(adminPayments).toContain("PaymentCommandCenter");
    expect(adminPayments).toContain("Environment &amp; 5×3 Matrix");
  });

  it("scores GEO/AEO readiness across answer-first, tables, FAQs, internal links & anti-slop gates", () => {
    const strong = evaluateGeoAeoReadiness({
      body_md: [
        "# Futsal Shoes vs Football Boots in Malaysia",
        "",
        "For indoor futsal courts in Kuala Lumpur, flat gum-rubber IC outsoles deliver the best grip and ankle stability, whereas AG or FG studs are required for turf and grass pitches.",
        "",
        "## Sole Plate Comparison",
        "| Surface | Outsole | Grip |",
        "| --- | --- | --- |",
        "| Indoor Court | IC Gum | High |",
        "",
        "## Pitch Format Timings",
        "| Format | Duration | Subs |",
        "| --- | --- | --- |",
        "| 5v5 Futsal | 40 min | Rolling |",
        "",
        "Explore [Malaysia sports hubs](/sports-malaysia), join [KL clubs](/clubs), or read our [pickup guide](/blog/futsal-guide).",
      ].join("\n"),
      faq: [
        { q: "Q1", a: "A1" },
        { q: "Q2", a: "A2" },
        { q: "Q3", a: "A3" },
        { q: "Q4", a: "A4" },
      ],
    });
    expect(strong.score).toBe(100);
    expect(strong.passes_gate).toBe(true);

    const weak = evaluateGeoAeoReadiness({
      body_md: "In today's fast-paced world, let us delve into a game-changer.",
      faq: [],
    });
    expect(weak.passes_gate).toBe(false);
    expect(weak.gates.ai_slop_hits).toBeGreaterThan(0);
  });
});
