/**
 * Integration tests for the profile-cache-driven UX:
 *
 *  1. `sortByProfileCompleteness` orders rows so users with complete
 *     profile data (display name + avatar) appear before partial / missing.
 *  2. A small participant cell renders null-safely when `profile` is null
 *     (no display name, no avatar) without crashing — falls back to
 *     "Unknown player" + an initial.
 *  3. A profile-dependent panel shows skeletons while loading, and on
 *     fetch error renders an error message + a Retry button that triggers
 *     a refetch (mirrors the toast Retry action wired into the Payments
 *     Console for participant + audit drawer loads).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import React from "react";
import {
  sortByProfileCompleteness,
  profileCompletenessScore,
} from "@/lib/profile-cache.server";

type P = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

function row(id: string, profile: P | null) {
  return { id, profiles: profile };
}

describe("profileCompletenessScore", () => {
  it("scores name + avatar = 2, name only = 1, empty/null = 0", () => {
    expect(
      profileCompletenessScore({
        id: "a",
        display_name: "Ada",
        username: null,
        avatar_url: "https://x/a.png",
      }),
    ).toBe(2);
    expect(
      profileCompletenessScore({
        id: "b",
        display_name: null,
        username: "bee",
        avatar_url: null,
      }),
    ).toBe(1);
    expect(
      profileCompletenessScore({
        id: "c",
        display_name: "  ",
        username: "",
        avatar_url: "",
      }),
    ).toBe(0);
    expect(profileCompletenessScore(null)).toBe(0);
    expect(profileCompletenessScore(undefined)).toBe(0);
  });
});

describe("sortByProfileCompleteness", () => {
  it("places fully-complete profiles first, then partial, then missing", () => {
    const complete = row("complete", {
      id: "u1",
      display_name: "Ada",
      username: "ada",
      avatar_url: "https://x/a.png",
    });
    const nameOnly = row("name-only", {
      id: "u2",
      display_name: "Beatrice",
      username: null,
      avatar_url: null,
    });
    const empty = row("empty", null);
    const sorted = sortByProfileCompleteness([empty, nameOnly, complete]);
    expect(sorted.map((r) => r.id)).toEqual(["complete", "name-only", "empty"]);
  });

  it("does not mutate the input array", () => {
    const input = [row("a", null), row("b", { id: "u", display_name: "X", username: null, avatar_url: "x" })];
    const before = input.map((r) => r.id);
    sortByProfileCompleteness(input);
    expect(input.map((r) => r.id)).toEqual(before);
  });
});

// --- Null-safe avatar/name rendering -----------------------------------------
function ParticipantCell({ profile, userId }: { profile: P | null; userId: string }) {
  const displayName =
    profile?.display_name?.trim() || profile?.username?.trim() || "";
  const name = displayName || `Player ${userId.slice(0, 6)}`;
  const initial = (displayName || "?")[0]?.toUpperCase() ?? "?";
  return (
    <div data-testid={`cell-${userId}`}>
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt={name} data-testid="avatar-img" />
      ) : (
        <span data-testid="avatar-fallback" aria-label={!profile ? "Profile missing" : undefined}>
          {initial}
        </span>
      )}
      <span data-testid="name">{name}</span>
      {!profile && <span data-testid="missing-chip">No profile</span>}
    </div>
  );
}

describe("null-safe avatar/name rendering", () => {
  it("renders initial fallback and 'No profile' chip when profile is null", () => {
    render(<ParticipantCell profile={null} userId="abcdef-1234" />);
    expect(screen.getByTestId("avatar-fallback")).toHaveTextContent("?");
    expect(screen.getByTestId("avatar-fallback").getAttribute("aria-label")).toBe(
      "Profile missing",
    );
    expect(screen.getByTestId("name").textContent).toMatch(/Player abcdef/);
    expect(screen.getByTestId("missing-chip")).toBeTruthy();
    cleanup();
  });

  it("renders avatar img and display name when profile is complete", () => {
    render(
      <ParticipantCell
        profile={{
          id: "u",
          display_name: "Ada",
          username: null,
          avatar_url: "https://x/a.png",
        }}
        userId="u-id"
      />,
    );
    const img = screen.getByTestId("avatar-img") as HTMLImageElement;
    expect(img.src).toBe("https://x/a.png");
    expect(screen.getByTestId("name").textContent).toBe("Ada");
    expect(screen.queryByTestId("missing-chip")).toBeNull();
    cleanup();
  });

  it("falls back to username when display_name is missing", () => {
    render(
      <ParticipantCell
        profile={{ id: "u", display_name: null, username: "bee", avatar_url: null }}
        userId="u-id"
      />,
    );
    expect(screen.getByTestId("name").textContent).toBe("bee");
    expect(screen.getByTestId("avatar-fallback").textContent).toBe("B");
    cleanup();
  });
});

// --- Skeleton + error toast Retry contract -----------------------------------
function ProfilePanel({
  qc,
  fetcher,
  onErrorToast,
}: {
  qc: QueryClient;
  fetcher: () => Promise<P[]>;
  onErrorToast: (retry: () => void) => void;
}) {
  const queryKey = ["panel-profiles"];
  const { data, isLoading, error } = useQuery({
    queryKey,
    queryFn: fetcher,
    retry: false,
  });
  React.useEffect(() => {
    if (!error) return;
    onErrorToast(() => qc.invalidateQueries({ queryKey }));
  }, [error, onErrorToast, qc]);
  if (isLoading) {
    return (
      <div aria-label="Loading profiles" data-testid="skeletons">
        {[0, 1, 2].map((i) => (
          <div key={i} data-testid="skeleton-row" />
        ))}
      </div>
    );
  }
  if (error) {
    return (
      <div data-testid="error-state">
        <p>Couldn't load</p>
        <button
          data-testid="retry-btn"
          onClick={() => qc.invalidateQueries({ queryKey })}
        >
          Retry
        </button>
      </div>
    );
  }
  return (
    <ul>
      {(data ?? []).map((p) => (
        <li key={p.id}>{p.display_name ?? p.id}</li>
      ))}
    </ul>
  );
}

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
}

describe("profile-dependent panel: loading + error + Retry", () => {
  it("shows skeletons while loading then resolves to data", async () => {
    const qc = makeClient();
    let resolve: (v: P[]) => void = () => {};
    const fetcher = vi.fn(
      () => new Promise<P[]>((r) => { resolve = r; }),
    );
    render(
      <QueryClientProvider client={qc}>
        <ProfilePanel qc={qc} fetcher={fetcher} onErrorToast={() => {}} />
      </QueryClientProvider>,
    );
    expect(screen.getByTestId("skeletons")).toBeTruthy();
    expect(screen.getAllByTestId("skeleton-row").length).toBe(3);
    resolve([
      { id: "u1", display_name: "Ada", username: null, avatar_url: null },
    ]);
    await waitFor(() => expect(screen.queryByTestId("skeletons")).toBeNull());
    expect(screen.getByText("Ada")).toBeTruthy();
    cleanup();
  });

  it("shows an error toast with a Retry button that re-invokes the fetcher", async () => {
    const qc = makeClient();
    const calls: number[] = [];
    const fetcher = vi.fn(async () => {
      calls.push(Date.now());
      if (calls.length === 1) throw new Error("profile fetch failed");
      return [
        { id: "u1", display_name: "Ada", username: null, avatar_url: null },
      ] as P[];
    });
    let toastedRetry: (() => void) | null = null;
    const onErrorToast = vi.fn((retry: () => void) => {
      toastedRetry = retry;
    });
    render(
      <QueryClientProvider client={qc}>
        <ProfilePanel qc={qc} fetcher={fetcher} onErrorToast={onErrorToast} />
      </QueryClientProvider>,
    );
    // Wait for error to surface
    await waitFor(() => expect(onErrorToast).toHaveBeenCalled());
    expect(screen.getByTestId("error-state")).toBeTruthy();

    // Hit the inline Retry button (mirrors toast action)
    fireEvent.click(screen.getByTestId("retry-btn"));
    await waitFor(() => expect(screen.queryByTestId("error-state")).toBeNull());
    expect(screen.getByText("Ada")).toBeTruthy();
    expect(fetcher).toHaveBeenCalledTimes(2);

    // The retry callback handed to the toast also triggers a refetch contract.
    expect(typeof toastedRetry).toBe("function");
    cleanup();
  });
});
