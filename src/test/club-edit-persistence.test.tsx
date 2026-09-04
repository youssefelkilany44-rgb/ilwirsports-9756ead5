import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React from "react";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ClubHeader } from "@/components/clubs/detail/ClubHeader";
import { ClubEditSheet } from "@/components/clubs/detail/ClubEditSheet";
import type { Authority } from "@/lib/club-authority";

// Mock dependencies
vi.mock("@/lib/i18n", () => ({
  useI18n: () => ({
    t: (k: string, vars?: any) => {
      if (k === "clubs.reliability") return `${vars?.percent}% Reliability`;
      return k;
    },
  }),
}));

vi.mock("@/hooks/use-user-id", () => ({
  useUserId: () => "user-owner-123",
}));

vi.mock("@/components/navigation/BackButton", () => ({
  BackButton: () => <button data-testid="back-button">Back</button>,
}));

vi.mock("@/components/staff/StaffClubChip", () => ({
  StaffClubChip: () => <div data-testid="staff-chip" />,
}));

vi.mock("@/components/clubs/ClubCrest", () => ({
  ClubCrest: ({ club }: any) => <div data-testid="club-crest">{club.name}</div>,
}));

vi.mock("@/components/clubs/ClubShareSheet", () => ({
  ClubShareSheet: () => null,
}));

vi.mock("@/components/clubs/detail/ClubPrimaryAction", () => ({
  ClubPrimaryAction: () => <button data-testid="primary-action">Action</button>,
}));

vi.mock("@/components/MediaUploader", () => ({
  MediaUploader: ({ label, onUploaded }: any) => (
    <button
      type="button"
      data-testid="mock-media-uploader"
      onClick={() => onUploaded?.({ publicUrl: "https://example.com/new-image.png" })}
    >
      {label}
    </button>
  ),
}));

const mockUpdateClub = vi.fn(async ({ data }: any) => ({
  ...data,
  slug: "persisted-slug",
  updated_at: new Date().toISOString(),
}));

vi.mock("@/lib/clubs.functions", () => ({
  updateClub: (args: any) => mockUpdateClub(args),
}));

const testClub = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  name: "Apex Athletes",
  slug: "apex-athletes",
  banner_url: "https://example.com/initial-banner.jpg",
  logo_url: "https://example.com/initial-logo.jpg",
  member_count: 25,
  region: "Kuala Lumpur",
  description: "Premier badminton club",
  reliability_pct: 95,
  is_recruiting: true,
  join_policy: "open",
};

afterEach(() => {
  cleanup();
});

describe("S-X27..S-X30: Club Edit Server Function & Logic Contract", () => {
  const src = readFileSync(resolve(process.cwd(), "src/lib/clubs.functions.ts"), "utf8");

  it("exports updateClub with POST method and requireSupabaseAuth", () => {
    expect(src).toContain('export const updateClub = createServerFn({ method: "POST" })');
    expect(src).toContain(".middleware([requireSupabaseAuth])");
  });

  it("validates input using zod schema matching club creation properties", () => {
    expect(src).toContain("clubId: z.string().uuid()");
    expect(src).toContain("name: z.string().trim().min(2).max(60).optional()");
    expect(src).toContain("logo_url: z.string().url().nullable().optional()");
    expect(src).toContain("banner_url: z.string().url().nullable().optional()");
  });

  it("slug is explicitly frozen (never accepted or updated)", () => {
    const updateClubFn = src.slice(src.indexOf("export const updateClub ="));
    const validatorSection = updateClubFn.slice(0, updateClubFn.indexOf(".handler("));
    // Validator does NOT accept slug
    expect(validatorSection).not.toContain("slug:");
    // Update handler does NOT update slug
    expect(updateClubFn).toContain("// Slug is frozen by design");
    expect(updateClubFn).not.toContain("updates.slug =");
  });

  it("enforces fail-closed server authorization (owner OR club_members admin/owner)", () => {
    const updateClubFn = src.slice(src.indexOf("export const updateClub ="));
    expect(updateClubFn).toContain("isCommunityClub(club) && club.owner_id === userId");
    expect(updateClubFn).toContain('memberRow?.role === "owner" || memberRow?.role === "admin"');
    expect(updateClubFn).toContain("Only club owners and admins can edit this club");
  });

  it("records audit log on successful update with before and after snapshots", () => {
    const updateClubFn = src.slice(src.indexOf("export const updateClub ="));
    expect(updateClubFn).toContain('action: "club.update"');
    expect(updateClubFn).toContain('targetTable: "clubs"');
    expect(updateClubFn).toContain("before: club");
    expect(updateClubFn).toContain("after: updatedClub");
  });
});

describe("S-X27..S-X30: Strava-style UI Controls & Negative Controls on ClubHeader", () => {
  it("renders all 3 Strava-style edit controls when authority is 'owner'", () => {
    render(<ClubHeader club={testClub} authority={"owner" as Authority} />);

    expect(screen.getByTestId("edit-club-button")).toBeInTheDocument();
    expect(screen.getByTestId("edit-crest-button")).toBeInTheDocument();
    expect(screen.getByTestId("edit-banner-button")).toBeInTheDocument();
  });

  it("renders all 3 Strava-style edit controls when authority is 'admin'", () => {
    render(<ClubHeader club={testClub} authority={"admin" as Authority} />);

    expect(screen.getByTestId("edit-club-button")).toBeInTheDocument();
    expect(screen.getByTestId("edit-crest-button")).toBeInTheDocument();
    expect(screen.getByTestId("edit-banner-button")).toBeInTheDocument();
  });

  it("NEGATIVE CONTROL: non-admin member sees ZERO edit controls", () => {
    render(<ClubHeader club={testClub} authority={"member" as Authority} />);

    expect(screen.queryByTestId("edit-club-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-crest-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-banner-button")).not.toBeInTheDocument();
  });

  it("NEGATIVE CONTROL: visitor sees ZERO edit controls", () => {
    render(<ClubHeader club={testClub} authority={"visitor" as Authority} />);

    expect(screen.queryByTestId("edit-club-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-crest-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-banner-button")).not.toBeInTheDocument();
  });

  it("NEGATIVE CONTROL: indeterminate viewer sees ZERO edit controls", () => {
    render(<ClubHeader club={testClub} authority={"indeterminate" as Authority} />);

    expect(screen.queryByTestId("edit-club-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-crest-button")).not.toBeInTheDocument();
    expect(screen.queryByTestId("edit-banner-button")).not.toBeInTheDocument();
  });

  it("publishes target sizes in tooltips on banner and crest buttons", () => {
    render(<ClubHeader club={testClub} authority={"owner" as Authority} />);

    expect(screen.getByTestId("edit-banner-button")).toHaveAttribute(
      "title",
      "Cover: 1200x400px (3:1)"
    );
    expect(screen.getByTestId("edit-crest-button")).toHaveAttribute(
      "title",
      "Crest: 400x400px (1:1)"
    );
  });
});

describe("S-X27..S-X30: ClubEditSheet Target Sizes & Persistence Interaction", () => {
  beforeEach(() => {
    mockUpdateClub.mockClear();
  });

  it("publishes target sizes in the edit sheet UI", () => {
    render(
      <ClubEditSheet
        club={testClub}
        open={true}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByText(/Cover: 1200x400px \(3:1\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Crest: 400x400px \(1:1\)/i)).toBeInTheDocument();
  });

  it("renders slug as disabled and read-only with permanent warning", () => {
    render(
      <ClubEditSheet
        club={testClub}
        open={true}
        onClose={vi.fn()}
      />
    );

    const slugInput = screen.getByDisplayValue("apex-athletes");
    expect(slugInput).toBeDisabled();
    expect(slugInput).toHaveAttribute("aria-readonly", "true");
    expect(screen.getByText(/Frozen for SEO & deep links/i)).toBeInTheDocument();
  });

  it("NEGATIVE CONTROL: updates crest and banner and asserts persistence payload", async () => {
    const onSaved = vi.fn();
    const onClose = vi.fn();

    render(
      <ClubEditSheet
        club={testClub}
        open={true}
        onClose={onClose}
        onSaved={onSaved}
      />
    );

    // Trigger crest and banner uploads
    const uploaders = screen.getAllByTestId("mock-media-uploader");
    expect(uploaders.length).toBe(2);

    // Banner uploader
    fireEvent.click(uploaders[0]);
    // Crest uploader
    fireEvent.click(uploaders[1]);

    // Submit form
    const saveButton = screen.getByRole("button", { name: /Save Changes/i });
    fireEvent.click(saveButton);

    await vi.waitFor(() => {
      expect(mockUpdateClub).toHaveBeenCalledTimes(1);
    });

    const callPayload = mockUpdateClub.mock.calls[0][0].data;
    expect(callPayload.clubId).toBe(testClub.id);
    expect(callPayload.name).toBe(testClub.name);
    expect(callPayload.banner_url).toBe("https://example.com/new-image.png");
    expect(callPayload.logo_url).toBe("https://example.com/new-image.png");
    // Ensure slug was NOT submitted
    expect(callPayload.slug).toBeUndefined();

    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
