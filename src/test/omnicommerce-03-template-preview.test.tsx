import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const h = vi.hoisted(() => {
  const initial = {
    user: { id: "03000000-0000-4000-8000-000000000003" } as { id: string } | null,
    authConfirmed: true,
    actorRevision: 0,
  };
  const server = { user: null, authConfirmed: false, actorRevision: 0 };
  const listeners = new Set<() => void>();
  return {
    auth: initial,
    server,
    listeners,
    subscribe: (fn: () => void) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    read: vi.fn(),
    project: vi.fn(),
  };
});
vi.mock("@/lib/auth-boot", () => ({
  authBoot: { getState: () => h.auth, subscribe: h.subscribe },
}));
vi.mock("@/lib/auth", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    useAuth: () =>
      useSyncExternalStore(
        h.subscribe,
        () => h.auth,
        () => h.server,
      ),
  };
});
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/store/visual-template.functions", () => ({
  getVisualTemplateFn: h.read,
  previewEntityTemplateFn: h.project,
}));
import { AuthenticatedTemplatePreview } from "@/components/store/AuthenticatedTemplatePreview";
import { VisualTemplatePreviewControls } from "@/components/admin/VisualTemplatePreviewControls";
import { defaultEntityTemplate } from "@/lib/store/visual-template";
import { newNode, type VisualDocument } from "@/lib/store/visual-page";
import {
  parseVisualTemplatePreview,
  type VisualTemplatePreviewMessage,
} from "@/lib/store/visual-template-preview";
const request = {
  templateId: "03000000-0000-4000-8000-000000000001",
  revision: 3,
  channel: "03000000-0000-4000-8000-000000000002",
};
const actorId = "03000000-0000-4000-8000-000000000003";
const otherActorId = "03000000-0000-4000-8000-000000000005";
const entity = { kind: "product" as const, slug: "public-product" };
const sourceWindow = () =>
  ({ postMessage: vi.fn(), closed: false }) as unknown as Window & {
    postMessage: ReturnType<typeof vi.fn>;
  };
let opener: ReturnType<typeof sourceWindow>;
function documentWith(heading: string) {
  const doc = defaultEntityTemplate("Private template title");
  const banner = newNode("rich_text", null);
  banner.settings.heading = heading;
  doc.nodes.push(banner);
  return doc;
}
function projection(document: VisualDocument) {
  return { document, products: [], articles: [], collections: [] };
}
function deferred<T>() {
  let resolve!: (value: T) => void, reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function message(data: unknown, source: Window = opener, origin = window.location.origin) {
  const event = new MessageEvent("message", { data, origin });
  Object.defineProperty(event, "source", { value: source });
  window.dispatchEvent(event);
}
function readyMessage() {
  const calls = opener.postMessage.mock.calls;
  return calls[calls.length - 1][0] as Extract<VisualTemplatePreviewMessage, { event: "ready" }>;
}
function preview(target = entity, req = request) {
  return (
    <AuthenticatedTemplatePreview entity={target} request={req} fallback={<p>Released page</p>}>
      <section>
        <h1>Real entity</h1>
        <button>Choose size</button>
      </section>
    </AuthenticatedTemplatePreview>
  );
}
function changeActor(id: string, actorRevision: number) {
  h.auth = { user: { id }, actorRevision, authConfirmed: true };
  h.listeners.forEach((listener) => listener());
}
beforeEach(() => {
  h.auth = { user: { id: actorId }, authConfirmed: true, actorRevision: 0 };
  h.read.mockReset().mockResolvedValue({ document: documentWith("Saved layout") });
  h.project
    .mockReset()
    .mockImplementation(async ({ data }: { data: { document: VisualDocument } }) =>
      projection(data.document),
    );
  opener = sourceWindow();
  Object.defineProperty(window, "opener", { value: opener, configurable: true });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  h.listeners.clear();
  Object.defineProperty(window, "opener", { value: null, configurable: true });
});
describe("authenticated native entity preview", () => {
  it("renders released fallback in SSR without fetching any private source", () => {
    expect(renderToStaticMarkup(preview())).toBe("<p>Released page</p>");
    expect(h.read).not.toHaveBeenCalled();
    expect(h.project).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "does not fetch private content for unconfirmed/anonymous auth (%s)",
    async (authConfirmed) => {
      h.auth = { user: null, authConfirmed, actorRevision: 0 };
      render(preview());
      expect(screen.getByText("Released page")).toBeInTheDocument();
      expect(h.read).not.toHaveBeenCalled();
      expect(h.project).not.toHaveBeenCalled();
    },
  );
  it("renders the actual native subtree once, read-only, through the shared layout renderer", async () => {
    render(preview());
    await screen.findByText("Saved layout");
    expect(screen.getAllByText("Choose size")).toHaveLength(1);
    expect(screen.getByText("Choose size").closest("[inert]")).not.toBeNull();
    expect(screen.queryByText("Released page")).toBeNull();
    expect(screen.queryByText("Private template title")).toBeNull();
    expect(screen.getByRole("link", { name: "Close preview" })).toHaveAttribute(
      "href",
      "/product/public-product",
    );
    expect(h.project).toHaveBeenCalledWith({ data: { entity, document: expect.any(Object) } });
  });
  it("falls back without exposing raw staff errors", async () => {
    h.read.mockRejectedValue(new Error("secret database diagnostics"));
    render(preview());
    expect(await screen.findByRole("alert")).toHaveTextContent("Private preview unavailable");
    expect(screen.getByText("Released page")).toBeInTheDocument();
    expect(screen.queryByText(/secret database/)).toBeNull();
    expect(h.project).not.toHaveBeenCalled();
  });
  it("rejects drafts from a wrong origin, window, channel, actor, nonce, revision or entity", async () => {
    render(preview());
    await screen.findByText("Saved layout");
    const draft = {
      ...readyMessage(),
      event: "draft",
      sequence: 1,
      document: documentWith("Must not show"),
    };
    act(() => {
      message(draft, opener, "https://outside.test");
      message(draft, sourceWindow());
      message({ ...draft, channel: crypto.randomUUID() });
      message({ ...draft, actorId: otherActorId });
      message({ ...draft, session: crypto.randomUUID() });
      message({ ...draft, revision: 4 });
      message({ ...draft, entity: { ...entity, slug: "other" } });
    });
    expect(h.project).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Must not show")).toBeNull();
  });
  it("projects actual unsaved input and discards an older saved result", async () => {
    const saved = deferred<{ document: VisualDocument }>();
    h.read.mockReturnValue(saved.promise);
    render(preview());
    const draft = documentWith("Unsaved current layout");
    act(() => message({ ...readyMessage(), event: "draft", sequence: 1, document: draft }));
    await screen.findByText("Unsaved current layout");
    await act(async () => saved.resolve({ document: documentWith("Obsolete saved result") }));
    expect(h.project).toHaveBeenCalledTimes(1);
    expect(h.project).toHaveBeenCalledWith({ data: { entity, document: draft } });
    expect(screen.queryByText("Obsolete saved result")).toBeNull();
  });
  it("hides the prior private layout while updating and ignores out-of-order sequences", async () => {
    render(preview());
    await screen.findByText("Saved layout");
    const envelope = readyMessage();
    act(() => message({ ...envelope, event: "pending", sequence: 2 }));
    expect(screen.queryByText("Saved layout")).toBeNull();
    const pending = deferred<ReturnType<typeof projection>>();
    h.project.mockReturnValueOnce(pending.promise);
    const draft = documentWith("Current draft");
    act(() => {
      message({ ...envelope, event: "draft", sequence: 3, document: draft });
      message({
        ...envelope,
        event: "draft",
        sequence: 1,
        document: documentWith("Older message"),
      });
    });
    expect(screen.getByText("Released page")).toBeInTheDocument();
    await act(async () => pending.resolve(projection(draft)));
    await screen.findByText("Current draft");
    expect(h.project).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Older message")).toBeNull();
    act(() => message({ ...envelope, event: "ended", sequence: 4 }));
    expect(screen.queryByText("Current draft")).toBeNull();
    expect(screen.getByText("Released page")).toBeInTheDocument();
  });
  it.each(["resolve", "reject"] as const)(
    "fences delayed %s and old message nonces across A→B→A",
    async (outcome) => {
      const old = deferred<ReturnType<typeof projection>>();
      h.project.mockReturnValueOnce(old.promise);
      render(preview());
      await waitFor(() => expect(h.project).toHaveBeenCalledTimes(1));
      const staleEnvelope = readyMessage();
      act(() => {
        changeActor(otherActorId, 1);
        changeActor(actorId, 2);
      });
      await screen.findByText("Saved layout");
      expect(readyMessage().session).not.toBe(staleEnvelope.session);
      await act(async () => {
        if (outcome === "resolve") old.resolve(projection(documentWith("Old actor result")));
        else old.reject(new Error("Old actor error"));
        message({
          ...staleEnvelope,
          event: "draft",
          sequence: 100,
          document: documentWith("Old actor message"),
        });
      });
      expect(screen.getByText("Saved layout")).toBeInTheDocument();
      expect(screen.queryByText("Old actor result")).toBeNull();
      expect(screen.queryByText("Old actor message")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(h.project).toHaveBeenCalledTimes(2);
    },
  );
  it("fences route changes and removes message/auth handlers on unmount", async () => {
    const first = deferred<{ document: VisualDocument }>();
    h.read.mockReturnValueOnce(first.promise);
    const view = render(preview());
    const staleEnvelope = readyMessage();
    view.rerender(preview({ ...entity, slug: "next-product" }));
    await screen.findByText("Saved layout");
    await act(async () => first.resolve({ document: documentWith("Previous route") }));
    expect(h.project).toHaveBeenCalledTimes(1);
    expect(h.project.mock.calls[0][0].data.entity.slug).toBe("next-product");
    view.unmount();
    expect(h.listeners.size).toBe(0);
    act(() =>
      message({
        ...staleEnvelope,
        event: "draft",
        sequence: 1,
        document: documentWith("Unmounted"),
      }),
    );
    expect(h.project).toHaveBeenCalledTimes(1);
  });
});
describe("editor native preview handoff", () => {
  function controls(document = documentWith("Editor draft"), revision = 3) {
    return (
      <VisualTemplatePreviewControls
        templateId={request.templateId}
        revision={revision}
        document={document}
      />
    );
  }
  function openControl(child: Window) {
    const open = vi.spyOn(window, "open").mockReturnValue(child);
    fireEvent.change(screen.getByLabelText("Public page slug"), { target: { value: entity.slug } });
    fireEvent.click(screen.getByRole("button", { name: "Open page preview" }));
    const url = new URL(String(open.mock.calls[0][0]));
    return { open, request: parseVisualTemplatePreview(url.search)!, url };
  }
  function editorReady(openRequest: typeof request) {
    return {
      type: "ilwir-template-preview-v1",
      event: "ready",
      ...openRequest,
      entity,
      actorId,
      session: "03000000-0000-4000-8000-000000000007",
    };
  }
  it("opens only on user action and sends the latest unsaved document only to its authenticated child", async () => {
    vi.useFakeTimers();
    const child = sourceWindow();
    const openSpy = vi.spyOn(window, "open").mockReturnValue(child);
    const view = render(controls());
    expect(openSpy).not.toHaveBeenCalled();
    const opened = openControl(child);
    expect(opened.url.pathname).toBe("/product/public-product");
    expect([...opened.url.searchParams.keys()]).toHaveLength(3);
    const ready = editorReady(opened.request);
    act(() => {
      message(ready, child, "https://outside.test");
      message(ready, sourceWindow());
      message({ ...ready, actorId: otherActorId }, child);
      message({ ...ready, channel: crypto.randomUUID() }, child);
    });
    expect(child.postMessage).not.toHaveBeenCalled();
    act(() => message(ready, child));
    expect(child.postMessage.mock.calls[0][0].event).toBe("pending");
    const latest = documentWith("Latest unsaved document");
    view.rerender(controls(latest));
    await act(async () => vi.advanceTimersByTime(260));
    const drafts = child.postMessage.mock.calls.filter(([payload]) => payload.event === "draft");
    expect(drafts).toHaveLength(1);
    expect(drafts[0][0].document).toEqual(latest);
    expect(drafts[0][1]).toBe(window.location.origin);
    expect(drafts[0][0].session).toBe(ready.session);
    view.unmount();
    expect(child.postMessage.mock.calls.at(-1)?.[0].event).toBe("ended");
    const count = child.postMessage.mock.calls.length;
    act(() => message(ready, child));
    expect(child.postMessage.mock.calls).toHaveLength(count);
    expect(h.listeners.size).toBe(0);
  });
  it("cancels queued drafts and clears its child reference after an account boundary", async () => {
    vi.useFakeTimers();
    const child = sourceWindow();
    render(controls());
    const opened = openControl(child),
      ready = editorReady(opened.request);
    act(() => {
      message(ready, child);
      changeActor(otherActorId, 1);
      changeActor(actorId, 2);
    });
    await act(async () => vi.advanceTimersByTime(300));
    expect(child.postMessage.mock.calls.some(([payload]) => payload.event === "draft")).toBe(false);
    expect(child.postMessage.mock.calls.at(-1)?.[0].event).toBe("ended");
    const count = child.postMessage.mock.calls.length;
    act(() => message(ready, child));
    expect(child.postMessage.mock.calls).toHaveLength(count);
    expect(opened.open).toHaveBeenCalledTimes(1);
  });
  it("ends the old revision handoff without reopening after a save", async () => {
    vi.useFakeTimers();
    const child = sourceWindow(),
      doc = documentWith("Edited");
    const view = render(controls(doc));
    const opened = openControl(child),
      ready = editorReady(opened.request);
    act(() => message(ready, child));
    view.rerender(controls(doc, 4));
    await act(async () => vi.advanceTimersByTime(300));
    expect(child.postMessage.mock.calls.at(-1)?.[0].event).toBe("ended");
    act(() => message(ready, child));
    expect(child.postMessage.mock.calls.some(([payload]) => payload.event === "draft")).toBe(false);
    expect(opened.open).toHaveBeenCalledTimes(1);
  });
});
