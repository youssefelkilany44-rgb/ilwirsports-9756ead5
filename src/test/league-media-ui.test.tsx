/**
 * Spec 024 T036 (US5, FR-031, SC-009): League Admin Media panel (MediaLinks).
 *
 * Paste a link, pick a kind, give a label. No file input. States: no media added, invalid link, server error,
 * success. Removal needs a reason of at least 8 characters. Server calls are mocked at the module boundary.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const serverFns = vi.hoisted(() => ({
  listStaffFixtureMedia: vi.fn(),
  addFixtureMedia: vi.fn(),
  removeFixtureMedia: vi.fn(),
}));

vi.mock("@/lib/leagues/fixture-media.functions", () => serverFns);

import { MediaLinks } from "@/components/leagues/admin/MediaLinks";

const FIXTURES = [{ id: "f1", label: "Round 1: Lions v Tigers" }];

const EXISTING = {
  id: "m1",
  kind: "full_match",
  url: "https://youtu.be/existing",
  label: "Full match replay",
  created_at: "2026-11-02T12:00:00Z",
};

beforeEach(() => {
  serverFns.listStaffFixtureMedia.mockResolvedValue([]);
  serverFns.addFixtureMedia.mockResolvedValue("new-id");
  serverFns.removeFixtureMedia.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

async function openPanel() {
  const user = userEvent.setup();
  const utils = render(<MediaLinks fixtures={FIXTURES} />);
  await screen.findByText(/No media added|Full match replay/);
  return { user, ...utils };
}

describe("MediaLinks: links only, never files (FR-031)", () => {
  it("renders no file input anywhere in the panel", async () => {
    const { container } = await openPanel();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });
});

describe("MediaLinks: states", () => {
  it("shows the empty state when the fixture has no media", async () => {
    await openPanel();
    expect(screen.getByText("No media added")).toBeInTheDocument();
  });

  it("lists existing links with their label and a remove control", async () => {
    serverFns.listStaffFixtureMedia.mockResolvedValue([EXISTING]);
    render(<MediaLinks fixtures={FIXTURES} />);
    expect(await screen.findByText("Full match replay")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Full match replay" })).toBeInTheDocument();
  });

  it("shows an error alert when the list cannot load", async () => {
    serverFns.listStaffFixtureMedia.mockRejectedValue(new Error("network down"));
    render(<MediaLinks fixtures={FIXTURES} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load/i);
  });
});

describe("MediaLinks: add a link", () => {
  it("refuses http and does not call the server", async () => {
    const { user } = await openPanel();
    await user.type(screen.getByLabelText(/^Link/), "http://youtube.com/watch?v=1");
    await user.type(screen.getByLabelText(/^Label/), "Full match");
    await user.click(screen.getByRole("button", { name: "Add link" }));

    const url = screen.getByLabelText(/^Link/);
    expect(url).toHaveAttribute("aria-invalid", "true");
    const describedBy = url.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent(/https/i);
    expect(screen.getByRole("alert")).toHaveTextContent(/https/i);
    expect(serverFns.addFixtureMedia).not.toHaveBeenCalled();
  });

  it("refuses a host that is not on the allow-list", async () => {
    const { user } = await openPanel();
    await user.type(screen.getByLabelText(/^Link/), "https://vimeo.com/x");
    await user.type(screen.getByLabelText(/^Label/), "Clip");
    await user.click(screen.getByRole("button", { name: "Add link" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/YouTube or Google Photos/);
    expect(serverFns.addFixtureMedia).not.toHaveBeenCalled();
  });

  it("requires a label", async () => {
    const { user } = await openPanel();
    await user.type(screen.getByLabelText(/^Link/), "https://youtu.be/abc");
    await user.click(screen.getByRole("button", { name: "Add link" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/label/i);
    expect(serverFns.addFixtureMedia).not.toHaveBeenCalled();
  });

  it("sends the chosen kind, the validated link and the label, then confirms", async () => {
    const { user } = await openPanel();
    await user.selectOptions(screen.getByLabelText(/^Kind/), "veo");
    await user.type(screen.getByLabelText(/^Link/), "https://youtu.be/abc");
    await user.type(screen.getByLabelText(/^Label/), "Final highlights");
    await user.click(screen.getByRole("button", { name: "Add link" }));

    await waitFor(() =>
      expect(serverFns.addFixtureMedia).toHaveBeenCalledWith({
        data: { fixtureId: "f1", kind: "veo", url: "https://youtu.be/abc", label: "Final highlights" },
      }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Link added");
  });

  it("shows the server's refusal as an alert", async () => {
    serverFns.addFixtureMedia.mockRejectedValue(new Error("forbidden: league media staff or competition staff only"));
    const { user } = await openPanel();
    await user.type(screen.getByLabelText(/^Link/), "https://youtu.be/abc");
    await user.type(screen.getByLabelText(/^Label/), "Clip");
    await user.click(screen.getByRole("button", { name: "Add link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/forbidden/);
  });
});

describe("MediaLinks: remove a link", () => {
  beforeEach(() => {
    serverFns.listStaffFixtureMedia.mockResolvedValue([EXISTING]);
  });

  it("asks for a reason of at least 8 characters before removing", async () => {
    const { user } = await openPanelWithExisting();
    await user.type(screen.getByLabelText(/^Reason for removal/), "no");
    await user.click(screen.getByRole("button", { name: "Remove Full match replay" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/8 characters/);
    expect(serverFns.removeFixtureMedia).not.toHaveBeenCalled();
  });

  it("removes the link with the reason and refreshes the list", async () => {
    serverFns.listStaffFixtureMedia.mockResolvedValueOnce([EXISTING]).mockResolvedValueOnce([]);
    const { user } = await openPanelWithExisting();
    await user.type(screen.getByLabelText(/^Reason for removal/), "Wrong fixture linked");
    await user.click(screen.getByRole("button", { name: "Remove Full match replay" }));
    await waitFor(() =>
      expect(serverFns.removeFixtureMedia).toHaveBeenCalledWith({
        data: { mediaId: "m1", reason: "Wrong fixture linked" },
      }),
    );
    expect(await screen.findByText("No media added")).toBeInTheDocument();
  });
});

async function openPanelWithExisting() {
  const user = userEvent.setup();
  const utils = render(<MediaLinks fixtures={FIXTURES} />);
  const list = await screen.findByRole("list", { name: "Links on this fixture" });
  expect(within(list).getByText("Full match replay")).toBeInTheDocument();
  return { user, ...utils };
}
