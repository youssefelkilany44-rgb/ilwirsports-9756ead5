import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const h = vi.hoisted(() => ({
  list: vi.fn(),
  read: vi.fn(),
  user: { id: "actor-a" } as { id: string } | null,
  confirmed: true,
  epoch: 1,
  token: "fixture-a",
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: h.user, authConfirmed: h.confirmed, actorRevision: h.epoch }),
}));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => ({
      user: h.user,
      authConfirmed: h.confirmed,
      actorRevision: h.epoch,
      session: { access_token: h.token },
    }),
  },
}));
vi.mock("@/lib/article-author-profile.functions", () => ({
  listAuthorProfilesFn: h.list,
  readPublicAuthorProfileFn: h.read,
}));
vi.mock("@/components/admin/AuthorProfilesManager", () => ({
  AuthorProfilesManager: () => <button>Manage profiles fixture</button>,
}));
import { ArticleAuthorPicker } from "@/components/admin/ArticleAuthorPicker";
const profile = {
  slug: "fixture-author",
  kind: "person",
  revision: 3,
  name: "Approved Fixture",
  aliases: ["Approved Fixture"],
  bio: "",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitUrl: null,
};
const item = {
  profile: {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "fixture-author",
    kind: "person",
    seededKey: null,
    version: 5,
    draftRevision: 4,
    publishedRevision: 3,
    publishedAt: "2026-11-25T00:00:00Z",
    archived: false,
  },
  name: "UNPUBLISHED DRAFT NAME",
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
beforeEach(() => {
  h.user = { id: "actor-a" };
  h.confirmed = true;
  h.epoch = 1;
  h.token = "fixture-a";
  h.list.mockReset().mockResolvedValue({ items: [item], nextCursor: null });
  h.read.mockReset().mockImplementation(async ({ data }) => ("slug" in data ? profile : null));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const open = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Choose published profile" }));
  await screen.findByRole("button", { name: "fixture-author" });
};
describe("article published author picker", () => {
  it("applies the verified published name instead of the draft list name", async () => {
    const change = vi.fn();
    render(<ArticleAuthorPicker value="Historical Fixture" onChange={change} />);
    await open();
    expect(screen.queryByText("UNPUBLISHED DRAFT NAME")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "fixture-author" }));
    await waitFor(() => expect(change).toHaveBeenCalledWith("Approved Fixture"));
    expect(h.read).toHaveBeenCalledWith({ data: { slug: "fixture-author" } });
  });
  it("omits draft-only and archived profiles from the choices", async () => {
    h.list.mockResolvedValue({
      items: [
        { ...item, profile: { ...item.profile, publishedRevision: null } },
        { ...item, profile: { ...item.profile, id: "archived-fixture", archived: true } },
      ],
      nextCursor: null,
    });
    render(<ArticleAuthorPicker value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose published profile" }));
    await screen.findByText("No published profiles on this page.");
    expect(screen.queryByRole("button", { name: "fixture-author" })).toBeNull();
  });
  it("refuses a different published revision and keeps the article byline intact", async () => {
    const change = vi.fn();
    h.read.mockResolvedValue({ ...profile, revision: 4 });
    render(<ArticleAuthorPicker value="Historical Fixture" onChange={change} />);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "fixture-author" }));
    await screen.findByRole("alert");
    expect(change).not.toHaveBeenCalled();
  });
  it("does not overwrite a byline manually changed while verification was pending", async () => {
    const pending = deferred<typeof profile>();
    const change = vi.fn();
    h.read.mockImplementation(({ data }) =>
      "slug" in data ? pending.promise : Promise.resolve(null),
    );
    const view = render(<ArticleAuthorPicker value="Historical Fixture" onChange={change} />);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "fixture-author" }));
    view.rerender(<ArticleAuthorPicker value="Manual Fixture" onChange={change} />);
    await act(async () => pending.resolve(profile));
    expect(change).not.toHaveBeenCalled();
  });
  it("does not apply a chosen profile after the editor unmounts", async () => {
    const pending = deferred<typeof profile>();
    const change = vi.fn();
    h.read.mockImplementation(({ data }) =>
      "slug" in data ? pending.promise : Promise.resolve(null),
    );
    const view = render(<ArticleAuthorPicker value="" onChange={change} />);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "fixture-author" }));
    view.unmount();
    await act(async () => pending.resolve(profile));
    expect(change).not.toHaveBeenCalled();
  });
  it("rejects a batched A-to-B-to-A account epoch change before a pending selection applies", async () => {
    const pending = deferred<typeof profile>();
    const change = vi.fn();
    h.read.mockImplementation(({ data }) =>
      "slug" in data ? pending.promise : Promise.resolve(null),
    );
    render(<ArticleAuthorPicker value="" onChange={change} />);
    await open();
    fireEvent.click(screen.getByRole("button", { name: "fixture-author" }));
    h.user = { id: "actor-b" };
    h.epoch = 2;
    h.user = { id: "actor-a" };
    h.epoch = 3;
    await act(async () => pending.resolve(profile));
    expect(change).not.toHaveBeenCalled();
  });
  it("does not present an unavailable list as a successful empty result", async () => {
    h.list.mockRejectedValue(new Error("schema unavailable"));
    render(<ArticleAuthorPicker value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose published profile" }));
    await screen.findByRole("alert");
    expect(screen.queryByText("No published profiles on this page.")).toBeNull();
  });
  it("fences the authenticated list at actual network emission after middleware awaits", async () => {
    const gate = deferred<void>(),
      transport = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", transport);
    h.list.mockImplementation(async ({ fetch: send }: { fetch: typeof fetch }) => {
      await gate.promise;
      await send("https://ilwirsports.app/fixture-function", {
        headers: { Authorization: "Bearer fixture-b" },
      });
      return { items: [item], nextCursor: null };
    });
    const view = render(<ArticleAuthorPicker value="" onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Choose published profile" }));
    h.user = { id: "actor-b" };
    h.epoch++;
    h.token = "fixture-b";
    view.rerender(<ArticleAuthorPicker value="" onChange={vi.fn()} />);
    await act(async () => gate.resolve());
    expect(transport).not.toHaveBeenCalled();
  });
  it("starts no profile reads before confirmed sign-in", () => {
    h.confirmed = false;
    render(<ArticleAuthorPicker value="" onChange={vi.fn()} />);
    expect(h.list).not.toHaveBeenCalled();
    expect(h.read).not.toHaveBeenCalled();
  });
});
