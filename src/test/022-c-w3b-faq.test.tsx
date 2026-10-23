/**
 * Phase C W3b — `/faq`.
 *
 * The FAQPage JSON-LD is built from the same question and answer data as the
 * visible page, so the structured data can never describe an answer the reader
 * does not see. Internal links are router links; the canonical is branded.
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";

vi.mock("@tanstack/react-router", async () => {
  const ReactModule = await import("react");
  return {
    createFileRoute: () => (options: Record<string, unknown>) => ({ options }),
    Link: ({ children, to, hash, ...props }: Record<string, any>) =>
      ReactModule.createElement("a", { ...props, href: hash ? `${to}#${hash}` : to }, children),
  };
});

import { Route } from "@/routes/faq";

afterEach(cleanup);

function headScripts(): any[] {
  const head = (Route.options as any).head() as { scripts: Array<{ children: string }> };
  return head.scripts.map((s) => JSON.parse(s.children));
}

function renderedQuestions(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll("section h2")).map((h) => h.textContent ?? "");
}

describe("Phase C W3b — FAQPage JSON-LD mirrors the visible Q&A", () => {
  it("emits one FAQPage node", () => {
    const faqPages = headScripts().filter((n) => n["@type"] === "FAQPage");
    expect(faqPages).toHaveLength(1);
  });

  it("its questions and answers are exactly the rendered ones", () => {
    const Page = (Route.options as any).component as React.ComponentType;
    const { container } = render(<Page />);
    const node = headScripts().find((n) => n["@type"] === "FAQPage");
    const questions = node.mainEntity.map((q: any) => q.name);
    expect(questions).toEqual(renderedQuestions(container));
    expect(questions.length).toBeGreaterThan(0);
    for (const entity of node.mainEntity) {
      expect(entity["@type"]).toBe("Question");
      expect(entity.acceptedAnswer["@type"]).toBe("Answer");
      expect(container.textContent).toContain(entity.acceptedAnswer.text);
    }
  });

  it("negative control: no placeholder or unevaluated template text in the structured data", () => {
    const serialised = JSON.stringify(headScripts());
    expect(serialised).not.toContain("${");
    expect(serialised).not.toContain("undefined");
  });
});

describe("Phase C W3b — canonical and links", () => {
  it("canonical and og:url use the branded origin", () => {
    const head = (Route.options as any).head() as {
      links: Array<{ rel: string; href: string }>;
      meta: Array<{ property?: string; content?: string }>;
    };
    expect(head.links.find((l) => l.rel === "canonical")?.href).toBe("https://ilwirsports.app/faq");
    expect(head.meta.find((m) => m.property === "og:url")?.content).toBe("https://ilwirsports.app/faq");
  });

  it("the related-policy links are router links, not raw anchors", () => {
    const src = readFileSync(resolvePath(process.cwd(), "src/routes/faq.tsx"), "utf8");
    expect(src).not.toMatch(/<a\s+[^>]*href="\//);
    expect(src).toMatch(/<Link[^>]*to="\/privacy"/);
    expect(src).toMatch(/<Link[^>]*to="\/terms"/);
  });

  it("the page stays indexable", () => {
    const head = (Route.options as any).head() as { meta: Array<{ name?: string; content?: string }> };
    expect(head.meta.find((m) => m.name === "robots")?.content).toBe("index,follow");
  });
});
