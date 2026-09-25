import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { toOneDisputeResult } from "@/lib/admin-competitions-hub.functions";
import { DisputeNote } from "@/components/admin/DisputeNote";

describe("dispute-result boundary shape (PostgREST one-to-one is an OBJECT)", () => {
  const row = {
    dispute_note: "Contested line call at 5–4.",
    sets: [{ a: 6, b: 4 }],
    reported_at: "2026-09-25T00:00:00Z",
    status: "disputed",
  };

  it("passes a one-to-one embedded object through untouched", () => {
    expect(toOneDisputeResult(row as any)).toEqual(row);
  });

  it("unwraps a legacy single-element array", () => {
    expect(toOneDisputeResult([row] as any)).toEqual(row);
  });

  it("maps null/undefined/empty-array to null (no result yet)", () => {
    expect(toOneDisputeResult(null)).toBeNull();
    expect(toOneDisputeResult(undefined)).toBeNull();
    expect(toOneDisputeResult([] as any)).toBeNull();
  });
});

describe("DisputeNote rendering", () => {
  it("list variant renders a nonempty note as text", () => {
    render(<DisputeNote note="Contested line call at 5–4." variant="list" />);
    expect(screen.getByText("Contested line call at 5–4.")).toBeInTheDocument();
  });

  it("list variant falls back when the result is null", () => {
    render(<DisputeNote note={null} variant="list" />);
    expect(screen.getByText("No note attached.")).toBeInTheDocument();
  });

  it("detail variant renders the quoted gold box for a nonempty note", () => {
    const { container } = render(<DisputeNote note="Net cord, rematch?" variant="detail" />);
    expect(screen.getByText("Net cord, rematch?")).toBeInTheDocument();
    expect(container.querySelector("div")).not.toBeNull();
  });

  it("detail variant renders nothing when the result is null", () => {
    const { container } = render(<DisputeNote note={null} variant="detail" />);
    expect(container.firstChild).toBeNull();
  });
});
