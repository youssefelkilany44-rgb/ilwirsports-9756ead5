import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthorProfilesPanel } from "@/components/admin/AuthorProfilesPanel";
import type { AuthorProfileMutation } from "@/lib/article-author-profile";
import type { MediaAsset } from "@/lib/store/media-library";

const mocks = vi.hoisted(() => ({
  state: {
    authConfirmed: true,
    actorRevision: 1,
    user: { id: "90000000-0000-4000-8000-000000000001" },
    session: { user: { id: "90000000-0000-4000-8000-000000000001" } },
  },
  listeners: new Set<() => void>(),
  chooseImage: null as ((asset: MediaAsset) => void) | null,
  list: vi.fn(),
  read: vi.fn(),
  save: vi.fn(),
  preview: vi.fn(),
  confirm: vi.fn(),
  recover: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ ...mocks.state, loading: false }) }));
vi.mock("@/lib/auth-boot", () => ({
  authBoot: {
    getState: () => mocks.state,
    subscribe: (listener: () => void) => {
      mocks.listeners.add(listener);
      return () => mocks.listeners.delete(listener);
    },
  },
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/article-author-profile.functions", () => ({
  listAuthorProfilesFn: mocks.list,
  getAuthorProfileFn: mocks.read,
  saveAuthorProfileDraftFn: mocks.save,
  previewAuthorProfileMutationFn: mocks.preview,
  confirmAuthorProfileMutationFn: mocks.confirm,
  getAuthorProfileOperationFn: mocks.recover,
}));
vi.mock("@/components/admin/MediaLibrary", () => ({
  MediaLibrary: ({ onSelect }: { onSelect: (asset: MediaAsset) => void }) => {
    mocks.chooseImage = onSelect;
    return <p>Profile media selection fixture</p>;
  },
}));

const id = "10000000-0000-4000-8000-000000000001";
const at = "2026-11-25T00:00:00.000Z";
const document = {
  name: "QA Contributor",
  aliases: ["QA Contributor"],
  bio: "Original supplied biography.",
  role: "",
  expertise: [],
  sports: [],
  education: [],
  languages: [],
  projects: [],
  portraitAssetId: null,
};
const profile = {
  id,
  slug: "writer-one",
  kind: "person",
  seededKey: null,
  version: 2,
  draftRevision: 2,
  publishedRevision: null,
  publishedAt: null,
  archived: false,
};
const editor = {
  profile,
  revision: {
    revision: 2,
    document,
    portrait: { source: "none", url: null, assetId: null, sha256: null, mime: null },
    createdAt: at,
  },
  history: [{ revision: 2, createdAt: at }],
};
function operationResult(request: AuthorProfileMutation) {
  return {
    id: request.id,
    requestId: request.requestId,
    action: request.action,
    version: 3,
    draftRevision: request.action === "save" ? 3 : 2,
    publishedRevision: request.action === "publish" ? 2 : null,
    appliedRevision: request.action === "archive" ? null : request.action === "save" ? 3 : 2,
    archived: request.action === "archive",
    committedAt: at,
  };
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
async function openProfile() {
  fireEvent.click(await screen.findByRole("button", { name: /QA Contributor/ }));
  await screen.findByLabelText("Biography");
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.listeners.clear();
  mocks.chooseImage = null;
  mocks.state = {
    authConfirmed: true,
    actorRevision: 1,
    user: { id: "90000000-0000-4000-8000-000000000001" },
    session: { user: { id: "90000000-0000-4000-8000-000000000001" } },
  };
  mocks.list.mockResolvedValue({ items: [{ profile, name: document.name }], nextCursor: null });
  mocks.read.mockResolvedValue(editor);
  mocks.save.mockImplementation(async ({ data }: { data: AuthorProfileMutation }) =>
    operationResult(data),
  );
  mocks.preview.mockImplementation(async ({ data }: { data: AuthorProfileMutation }) => ({
    request: data,
    profile,
    revision: data.action === "publish" ? editor.revision : null,
    token: "test-preview-proof",
    approvalMeaning:
      "An authenticated administrator approves this saved revision; this is not external credential verification.",
  }));
  mocks.confirm.mockImplementation(async ({ data }: { data: { request: AuthorProfileMutation } }) =>
    operationResult(data.request),
  );
  mocks.recover.mockResolvedValue(null);
});
afterEach(cleanup);

describe("author profile panel", () => {
  it("does not load private profiles before auth is confirmed", () => {
    mocks.state.authConfirmed = false;
    render(<AuthorProfilesPanel />);
    expect(screen.getByText("Confirming your sign-in…")).toBeTruthy();
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it("keeps creation unavailable when server authority is denied", async () => {
    mocks.list.mockRejectedValue(new Error("Admin access required"));
    render(<AuthorProfilesPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Administrator access is required");
    expect(screen.getByRole("button", { name: "New profile" })).toBeDisabled();
  });
  it("saves a private draft without automatic publication and preserves multiline bylines", async () => {
    render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.change(screen.getByLabelText("Biography"), {
      target: { value: "Updated supplied biography." },
    });
    fireEvent.change(screen.getByLabelText("Exact article bylines (one per line)"), {
      target: { value: "QA Contributor\nHistorical QA Byline\n" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save unpublished draft" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const request = mocks.save.mock.calls[0]![0].data as AuthorProfileMutation;
    expect(request).toMatchObject({
      action: "save",
      expectedVersion: 2,
      document: {
        bio: "Updated supplied biography.",
        aliases: ["QA Contributor", "Historical QA Byline"],
      },
    });
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("rejects a GIF selection locally without changing the draft or starting a save", async () => {
    render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.click(screen.getByRole("button", { name: "Choose public image" }));
    const select = mocks.chooseImage;
    expect(select).not.toBeNull();
    act(() =>
      select!({
        id: "10000000-0000-4000-8000-000000000099",
        mime: "image/gif",
        sha256: "a".repeat(64),
        path: "library/" + "a".repeat(64) + ".gif",
        bytes: 128,
        name: "Fixture animation",
        folder: "fixtures",
        alt: "Fixture image",
        focal_x: 0.5,
        focal_y: 0.5,
        version: 1,
        archived: false,
        publicUrl:
          "https://storage.example.test/storage/v1/object/public/store-assets/library/" +
          "a".repeat(64) +
          ".gif",
      }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a JPEG, PNG or WebP image");
    expect(screen.getByRole("button", { name: "Remove draft image" })).toBeDisabled();
    expect(screen.getByLabelText("Biography")).toHaveValue(document.bio);
    expect(screen.queryByAltText("Selected author portrait")).toBeNull();
    expect(screen.queryByLabelText("Pending profile operation")).toBeNull();
    expect(mocks.save).not.toHaveBeenCalled();
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.confirm).not.toHaveBeenCalled();
  });
  it("keeps a supported public raster selection available for an explicit draft save", async () => {
    render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.click(screen.getByRole("button", { name: "Choose public image" }));
    const select = mocks.chooseImage;
    expect(select).not.toBeNull();
    act(() =>
      select!({
        id: "10000000-0000-4000-8000-000000000099",
        mime: "image/png",
        sha256: "b".repeat(64),
        path: "library/" + "b".repeat(64) + ".png",
        bytes: 128,
        name: "Fixture portrait",
        folder: "fixtures",
        alt: "Fixture portrait",
        focal_x: 0.5,
        focal_y: 0.5,
        version: 1,
        archived: false,
        publicUrl:
          "https://storage.example.test/storage/v1/object/public/store-assets/library/" +
          "b".repeat(64) +
          ".png",
      }),
    );
    expect(screen.getByRole("button", { name: "Remove draft image" })).toBeEnabled();
    expect(screen.getByAltText("Selected author portrait")).toBeTruthy();
    expect(mocks.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Save unpublished draft" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    expect(mocks.save.mock.calls[0]![0].data).toMatchObject({
      action: "save",
      document: { portraitAssetId: "10000000-0000-4000-8000-000000000099" },
    });
  });
  it("locks the draft after an uncertain response and retries the same frozen request", async () => {
    mocks.save.mockRejectedValueOnce(new Error("Response lost"));
    render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.change(screen.getByLabelText("Biography"), {
      target: { value: "A reviewed draft change." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save unpublished draft" }));
    await screen.findByRole("button", { name: "Retry same request" });
    expect(screen.getByLabelText("Biography")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry same request" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
    expect(mocks.save.mock.calls[1]![0].data).toEqual(mocks.save.mock.calls[0]![0].data);
  });
  it("recovers the durable receipt without creating a second save", async () => {
    mocks.save.mockRejectedValueOnce(new Error("Response lost"));
    mocks.recover.mockImplementation(async ({ data }: { data: AuthorProfileMutation }) =>
      operationResult(data),
    );
    render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.click(screen.getByRole("button", { name: "Save unpublished draft" }));
    fireEvent.click(await screen.findByRole("button", { name: "Check saved result" }));
    await screen.findByText(/Saved receipt: save/);
    expect(mocks.save).toHaveBeenCalledTimes(1);
    expect(mocks.recover.mock.calls[0]![0].data).toEqual(mocks.save.mock.calls[0]![0].data);
  });
  it("requires explicit saved-revision approval and invalidates its preview on editing", async () => {
    render(<AuthorProfilesPanel />);
    await openProfile();
    expect(screen.getByRole("button", { name: "Preview publication" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Approval note"), {
      target: { value: "Reviewed supplied facts and image attribution." },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Preview publication" }));
    await screen.findByRole("region", { name: "Profile approval preview" });
    expect(mocks.confirm).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Biography"), { target: { value: "Unsaved change" } });
    expect(screen.queryByRole("region", { name: "Profile approval preview" })).toBeNull();
    expect(screen.getByRole("button", { name: "Preview publication" })).toBeDisabled();
  });
  it("drops a late A-to-B-to-A response across the actor epoch fence", async () => {
    const late = deferred<typeof editor>();
    mocks.read.mockReturnValueOnce(late.promise);
    const rendered = render(<AuthorProfilesPanel />);
    fireEvent.click(await screen.findByRole("button", { name: /QA Contributor/ }));
    await act(async () => {
      mocks.state = {
        ...mocks.state,
        actorRevision: 2,
        user: { id: "other-actor" },
        session: { user: { id: "other-actor" } },
      };
      for (const listener of mocks.listeners) listener();
      mocks.state = {
        ...mocks.state,
        actorRevision: 3,
        user: { id: "90000000-0000-4000-8000-000000000001" },
        session: { user: { id: "90000000-0000-4000-8000-000000000001" } },
      };
      for (const listener of mocks.listeners) listener();
      rendered.rerender(<AuthorProfilesPanel />);
      late.resolve({
        ...editor,
        revision: { ...editor.revision, document: { ...document, bio: "Old actor private draft" } },
      });
    });
    expect(screen.queryByDisplayValue("Old actor private draft")).toBeNull();
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it("does not continue read-back after an in-flight save finishes following unmount", async () => {
    const late = deferred<ReturnType<typeof operationResult>>();
    mocks.save.mockReturnValueOnce(late.promise);
    const rendered = render(<AuthorProfilesPanel />);
    await openProfile();
    fireEvent.click(screen.getByRole("button", { name: "Save unpublished draft" }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(1));
    const reads = mocks.read.mock.calls.length;
    const lists = mocks.list.mock.calls.length;
    const request = mocks.save.mock.calls[0]![0].data as AuthorProfileMutation;
    rendered.unmount();
    await act(async () => late.resolve(operationResult(request)));
    expect(mocks.read).toHaveBeenCalledTimes(reads);
    expect(mocks.list).toHaveBeenCalledTimes(lists);
  });
  it("keeps a StrictMode predecessor from unlocking or replacing the new initial read", async () => {
    const old = deferred<{
      items: { profile: typeof profile; name: string }[];
      nextCursor: null;
    }>();
    const fresh = deferred<{
      items: { profile: typeof profile; name: string }[];
      nextCursor: null;
    }>();
    mocks.list.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);
    render(<AuthorProfilesPanel />, { reactStrictMode: true });
    await waitFor(() => expect(mocks.list).toHaveBeenCalledTimes(2));
    await act(async () =>
      old.resolve({ items: [{ profile, name: "Stale predecessor" }], nextCursor: null }),
    );
    expect(screen.queryByText("Stale predecessor")).toBeNull();
    expect(screen.getByText("Checking the saved profile…")).toBeTruthy();
    await act(async () =>
      fresh.resolve({ items: [{ profile, name: document.name }], nextCursor: null }),
    );
    expect(await screen.findByRole("button", { name: /QA Contributor/ })).toBeTruthy();
  });
});
