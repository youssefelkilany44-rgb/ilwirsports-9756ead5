import React from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MerchantArtworkPicker } from "@/components/admin/MerchantArtworkPicker";
import { frameDimensions, frameTimestamp } from "@/lib/store/merchant-artwork";

vi.mock("@/components/admin/MediaLibrary", () => ({
  MediaLibrary: ({ onSelect, imagesOnly, videoUrl }: {
    onSelect: (asset: { archived: boolean; mime: string; publicUrl: string }) => void;
    imagesOnly: boolean;
    videoUrl?: string | null;
  }) => (
    <section>
      <span>{imagesOnly ? "Images only" : "All media"}</span>
      <span>{videoUrl}</span>
      <button onClick={() => onSelect({archived:true,mime:"image/png",publicUrl:"https://example.test/archive.png"})}>Archived</button>
      <button onClick={() => onSelect({archived:false,mime:"video/mp4",publicUrl:"https://example.test/video.mp4"})}>Video</button>
      <button onClick={() => onSelect({archived:false,mime:"image/jpeg",publicUrl:"https://example.test/verified.jpg"})}>Verified image</button>
    </section>
  ),
}));
afterEach(cleanup);
describe("Merchant artwork recovery", () => {
  it("opens the image-only verified library, passes the video source, rejects invalid selections and commits a verified image", () => {
    const change = vi.fn();
    render(<MerchantArtworkPicker label="Poster" value={null} onChange={change} videoUrl="https://example.test/video.mp4" />);
    fireEvent.click(screen.getByRole("button",{name:"Choose verified artwork"}));
    expect(screen.getByText("Images only")).toBeTruthy();
    expect(screen.getByText("https://example.test/video.mp4")).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Archived"}));
    fireEvent.click(screen.getByRole("button",{name:"Video"}));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Verified image"}));
    expect(change).toHaveBeenCalledOnce();
    expect(change).toHaveBeenCalledWith("https://example.test/verified.jpg");
    expect(screen.queryByText("Images only")).toBeNull();
  });
  it("clears only the selected reference", () => {
    const change = vi.fn();
    render(<MerchantArtworkPicker label="Thumbnail" value="https://example.test/old.jpg" onChange={change} />);
    fireEvent.click(screen.getByRole("button",{name:"Clear reference"}));
    expect(change).toHaveBeenCalledWith(null);
  });
  it("bounds frame dimensions and rejects invalid timestamps", () => {
    expect(frameDimensions(3200,1800)).toEqual({width:1600,height:900});
    expect(frameTimestamp(2,10)).toBe(2);
    expect(()=>frameTimestamp(10,10)).toThrow();
    expect(()=>frameTimestamp(NaN,10)).toThrow();
  });
});
