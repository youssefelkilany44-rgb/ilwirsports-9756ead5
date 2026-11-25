vi.mock("@tanstack/react-router", () => ({
  useRouterState: ({
    select,
  }: {
    select: (state: { location: { searchStr: string } }) => unknown;
  }) => select({ location: { searchStr: "" } }),
}));
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EntityTemplateLayout } from "@/components/store/EntityTemplateLayout";
import { defaultEntityTemplate } from "@/lib/store/visual-template";
import { newNode } from "@/lib/store/visual-page";
import type { LoadedEntityTemplate } from "@/lib/store/visual-template.loader";
const entity = { kind: "product" as const, slug: "current-product" };
function released(): NonNullable<LoadedEntityTemplate> {
  const document = defaultEntityTemplate("Internal authoring title");
  const heading = newNode("rich_text", null);
  heading.settings.heading = "Care for your kit";
  document.nodes.push(heading);
  return {
    document,
    entity,
    products: [],
    articles: [],
    collections: [],
    revision: 4,
    templateId: "03000000-0000-4000-8000-000000000001",
    templateRevision: 2,
  };
}
afterEach(cleanup);
describe("native entity journey within assigned layouts", () => {
  it("returns identical native markup when no optional release is available", () => {
    const native = (
      <section>
        <h1>Current product</h1>
        <button>Choose size</button>
      </section>
    );
    expect(
      renderToStaticMarkup(
        <EntityTemplateLayout entity={entity} template={null}>
          {native}
        </EntityTemplateLayout>,
      ),
    ).toBe(renderToStaticMarkup(native));
  });
  it("renders the pinned presentation while retaining one working native control", () => {
    const choose = vi.fn();
    render(
      <EntityTemplateLayout entity={entity} template={released()}>
        <section>
          <h1>Current product</h1>
          <button onClick={choose}>Choose size</button>
        </section>
      </EntityTemplateLayout>,
    );
    expect(screen.getAllByRole("button", { name: "Choose size" })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("Care for your kit")).toBeTruthy();
    expect(screen.queryByText("Internal authoring title")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Choose size" }));
    expect(choose).toHaveBeenCalledTimes(1);
  });
});
