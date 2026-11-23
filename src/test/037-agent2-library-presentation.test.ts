import { describe, expect, it } from "vitest";
import { libraryAccessPresentation, libraryTicketFailureCopy } from "@/lib/store/library-presentation";

describe("Spec037 A21 Library truth and secure access presentation", () => {
  it("uses accurate singular/plural download allowances", () => {
    expect(libraryAccessPresentation({downloadsLeft:5,version:2}).label).toBe("5 downloads remaining");
    expect(libraryAccessPresentation({downloadsLeft:1,version:2}).label).toBe("1 download remaining");
    expect(libraryAccessPresentation({downloadsLeft:0,version:2})).toMatchObject({kind:"exhausted",canDownload:false});
  });
  it("does not turn unknown or NULL limits into unlimited or zero", () => {
    expect(libraryAccessPresentation({downloadsLeft:null,version:2})).toMatchObject({kind:"unknown",canDownload:false});
    expect(libraryAccessPresentation({downloadsLeft:NaN,version:2}).kind).toBe("unknown");
    expect(libraryAccessPresentation({downloadsLeft:-1,version:2}).kind).toBe("unknown");
    expect(libraryAccessPresentation({downloadsLeft:null,version:2,unlimitedDownloads:true})).toMatchObject({kind:"unlimited",canDownload:true});
  });
  it("never offers downloads for revoked, expired, or missing current file", () => {
    expect(libraryAccessPresentation({accessStatus:"revoked",downloadsLeft:3,version:1}).kind).toBe("revoked");
    expect(libraryAccessPresentation({downloadsLeft:3,version:1,expiresAt:"2026-01-01"},Date.parse("2026-11-24")).kind).toBe("expired");
    expect(libraryAccessPresentation({downloadsLeft:3,version:null}).kind).toBe("file_unavailable");
    expect(libraryAccessPresentation({downloadsLeft:3,assetReady:false,version:1}).canDownload).toBe(false);
  });
  it("explains real ticket refusals without promising access", () => {
    expect(libraryTicketFailureCopy("revoked")).toMatch(/revoked/i);
    expect(libraryTicketFailureCopy("asset_missing")).toMatch(/unavailable/i);
    expect(libraryTicketFailureCopy("delivery_unavailable")).toMatch(/try again/i);
  });
});
