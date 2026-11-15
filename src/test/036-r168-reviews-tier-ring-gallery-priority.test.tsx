import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { ReviewPlayerIdentity } from "@/components/reviews/ReviewPlayerIdentity";
import { PublicSessionGallery } from "@/components/reviews/PublicSessionGallery";

afterEach(cleanup);
function wrap(children: React.ReactNode) {
  return <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
}

describe("Spec036 R168 public review profile/tier visual acceptance", () => {
  it("uses canonical AvatarTier's holographic ring without printing pro or free text", () => {
    const profile = {
      display_name: "YUSUF",
      avatar_url: "https://example.invalid/avatar.webp",
      display_tier: "pro",
    };
    const { container } = render(<ReviewPlayerIdentity profile={profile} />);
    expect(screen.getByText("YUSUF")).toBeVisible();
    expect(screen.queryByText("pro")).toBeNull();
    expect(screen.queryByText("free")).toBeNull();
    expect(container.querySelector(".tier-ring-spin")).not.toBeNull();
    expect(container.querySelector("img")).not.toBeNull();
    expect(container.textContent).not.toContain("YUSUFpro");
  });
  it("never invents public avatar or tier when the public profile is suppressed", () => {
    render(<ReviewPlayerIdentity profile={null} fallback="Anonymous player" />);
    expect(screen.getByText("Anonymous player")).toBeVisible();
    expect(document.querySelector("img")).toBeNull();
    expect(screen.queryByTitle(/ILWIR tier/)).toBeNull();
  });
  it("prioritizes the first signed session photo without downloading all gallery media eagerly", () => {
    render(
      wrap(
        <PublicSessionGallery
          photos={[
            {
              id: "one",
              url: "https://example.invalid/one.jpg",
              is_video: false,
              caption: "Match photo",
            },
            { id: "two", url: "https://example.invalid/two.jpg", is_video: false, caption: "Team" },
          ]}
        />,
      ),
    );
    expect(screen.getByRole("img", { name: "Match photo" })).toHaveAttribute("loading", "eager");
    expect(screen.getByRole("img", { name: "Team" })).toHaveAttribute("loading", "lazy");
  });
  it("does not remove video controls or moderation/XP separation", () => {
    render(
      wrap(
        <PublicSessionGallery
          photos={[
            {
              id: "v",
              url: "https://example.invalid/test.mp4",
              is_video: true,
              caption: "Session video",
            },
          ]}
        />,
      ),
    );
    const video = screen.getByLabelText("Session video");
    expect(video.tagName).toBe("VIDEO");
    expect(video).toHaveAttribute("controls");
    const page = readFileSync(
      resolve(process.cwd(), "src/routes/sessions_.$sessionId.recap.tsx"),
      "utf8",
    );
    expect(page).toContain("MVP awards &amp; recognitions");
    expect(page).toContain("Official MVP winner XP");
    expect(page).toContain("joining, voting and review XP are listed separately below");
    expect(page).toContain("<RecapXpActivity sessionId={actualSessionId} />");
  });
});
