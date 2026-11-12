import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { presentEndedSessionTemplate } from "@/lib/session-review/historical-article";
import { getPublicMatchdayFacts } from "@/lib/session-review/public-matchday-facts.server";
import type { PublicMatchdayFacts } from "@/lib/session-review/public-matchday-facts";

const facts: PublicMatchdayFacts = {
  host: { name: "Public Host", avatar_url: "https://example.org/host.png" },
  public_reviewers: [],
  hosted_completed: 41, venue_prior_completed: 2,
  joined_count: 7, verified_count: 3,
  capacity: 30, fee_cents: 500, currency: "MYR", host_instructions: "Bring indoor shoes",
};
const tag = (title: string, body: string) =>
  "## " + title + "\n\n<!-- session-facts:start -->\n" + body + "\n<!-- session-facts:end -->";
const generated = [
  tag("Who is coming", "7 booked · 23 spots left."),
  tag("The host", "Hosted by the session organizer.\n\n40 sessions hosted on ILWIR."),
  tag("The venue on ILWIR", "0 past ILWIR sessions recorded at this venue."),
  tag("What to bring and how to join",
    "Use the Join action on the session page and follow the host's listed arrival and equipment details.\n\nPayment uses the ILWIR DuitNow QR flow; upload the receipt for host review."),
].join("\n\n");

describe("A84/A85 dated matchday journal", () => {
  it("corrects only deterministic historical facts from current public aggregates", () => {
    const corrected = presentEndedSessionTemplate(generated, facts);
    expect(corrected).toContain("## Who joined");
    expect(corrected).toContain("7 players joined the session.");
    expect(corrected).toContain("3 verified check-ins were recorded.");
    expect(corrected).toContain("Hosted by Public Host.");
    expect(corrected).toContain("41 completed public sessions");
    expect(corrected).toContain("2 earlier public sessions");
    expect(corrected).toContain("Bring indoor shoes");
    expect(corrected).toContain("The listed fee was MYR 5.00.");
    expect(corrected).not.toContain("Who is coming");
    expect(corrected).not.toContain("spaces left");
    expect(corrected).not.toContain("DuitNow QR");
    expect(generated).toContain("7 booked"); // DB/editorial content is unchanged.
  });

  it("preserves added report paragraphs while correcting stale generated booking and host stats", () => {
    const enriched = generated
      .replace("7 booked · 23 spots left.",
        "Official logs show zero verified check-ins and no recorded member reviews upon conclusion.\n\n7 booked · 23 spots left.")
      .replace("Hosted by the session organizer.\n\n40 sessions hosted on ILWIR.",
        "Hosted by the session organizer.\n\nA host-written note remains here.\n\n40 sessions hosted on ILWIR.");
    const result = presentEndedSessionTemplate(enriched, facts);
    expect(result).toContain("## Who joined");
    expect(result).toContain("Official logs show zero verified check-ins");
    expect(result).toContain("A host-written note remains here.");
    expect(result).toContain("7 players joined the session.");
    expect(result).toContain("Hosted by Public Host.");
    expect(result).toContain("41 completed public sessions");
    expect(result).not.toContain("7 booked");
  });

  it("keeps editorial text before the generated marker and never crosses another heading", () => {
    const prefaced = generated.replace(
      "## Who is coming\n\n<!-- session-facts:start -->",
      "## Who is coming\n\nOfficial logs show zero verified check-ins and no recorded member reviews.\n\n<!-- session-facts:start -->",
    );
    const projected = presentEndedSessionTemplate(prefaced, facts);
    expect(projected).toContain("## Who joined");
    expect(projected).toContain("Official logs show zero verified check-ins");
    expect(projected).toContain("7 players joined the session.");
    expect(projected).not.toContain("7 booked");

    const manuallyAuthored = generated.replace(
      tag("Who is coming", "7 booked · 23 spots left."),
      "## Who is coming\n\nThis section was written by the host.",
    );
    const untouched = presentEndedSessionTemplate(manuallyAuthored, facts);
    expect(untouched).toContain("## Who is coming");
    expect(untouched).toContain("This section was written by the host.");
    expect(untouched).not.toContain("## Who joined");
  });

  it("updates only the obsolete generated FAQ wording after the session ends", () => {
    // Actual CMS-generated FAQ ends with the session-facts closing marker,
    // immediately after an escaped final dot. A previous global regex missed
    // this shape and left "28 spots left" public after the match.
    const stockFaq = "\n\n## Frequently asked questions\n\n<!-- session-facts:start -->\n" +
      "### What format is this session?\n\nFutsal 5v5\n\n" +
      "### How many places remain?\n\n2 booked; 28 spots left\\.\n<!-- session-facts:end -->";
    const original = generated + stockFaq;
    const projected = presentEndedSessionTemplate(original, facts);
    expect(projected).toContain("### How many players joined?\n\n7 players joined the session.");
    expect(projected).not.toContain("2 booked; 28 spots");
    expect(projected).toContain("### What format is this session?\n\nFutsal 5v5");
    expect(projected).toContain("<!-- session-facts:end -->");
    expect(original).toContain("2 booked; 28 spots");

    // Without a marked FAQ, an author's own content stays immutable.
    const manualFaq = generated + "\n\n## Frequently asked questions\n\n### How many places remain?\n\n2 booked; 28 spots left\\.";
    expect(presentEndedSessionTemplate(manualFaq, facts)).toContain("2 booked; 28 spots left\\.");
  });

  it("preserves manual content and manually edited generated sections", () => {
    const manual = "## Who is coming\n\nI, the host, personally wrote this.";
    expect(presentEndedSessionTemplate(manual, facts)).toBe(manual);
    const custom = generated.replace("7 booked · 23 spots left.", "Our squad wrote our own match story.");
    expect(presentEndedSessionTemplate(custom, facts)).toContain("Our squad wrote our own match story.");
    expect(presentEndedSessionTemplate(generated, null)).toBe(generated);
  });

  it("guest reviews use the existing verified claim process; trophy is a real icon", () => {
    const review = readFileSync("src/routes/sessions_.$sessionId.review.tsx", "utf8");
    expect(review).toContain("<Trophy aria-hidden");
    expect(review).not.toContain("ðŸ");
    expect(review).toContain('reviewerKind="guest"');
    expect(review).toContain("onSubmit={handleReviewSubmit}");
    expect(review).toContain('signedIn={false}');
    expect(review).toContain("An email address");
    expect(review).toContain('<SessionWrapupCard sessionId={sessionId} status="completed" />');
    const reader = readFileSync("src/components/reviews/SessionReviewPublicReader.tsx", "utf8");
    expect(reader).toContain("presentEndedSessionTemplate");
    expect(reader).toContain('data-testid="consented-verified-reviewer-photos"');
    expect(reader).toContain("Only players who agreed");
  });

  it("has no unauthenticated private nominee profile leak and no user-provided attendance proof", () => {
    const s = readFileSync("src/lib/session-wrapup.functions.ts", "utf8");
    expect(s).toContain("mayReadRoster");
    expect(s).toContain("loadMvpNomineeRoll(data.session_id)");
    expect(s).toContain("can_open_voting:");
    expect(s).toContain('error: "voting_window_ended"');
    expect(s).toContain('auto_close: false');
  });
});

describe("consented public reviewer avatars", () => {
  it("reveals only players with reviewed opt-in and public profiles", async () => {
    const calls: Array<{ table: string; conditions: [string,string,unknown][] }> = [];
    const db:any = {from: vi.fn((table:string) => {
      const conditions:Array<[string,string,unknown]>=[];
      calls.push({table, conditions});
      const q:any = {
        select:()=>q,eq:(key:string,value:unknown)=>{conditions.push(["eq",key,value]);return q;},
        in:(key:string,ids:string[])=>{conditions.push(["in",key,ids]);return q;},
        order:()=>q,limit:()=>q,lt:()=>q,maybeSingle:()=>Promise.resolve({data:null,error:null}),
        then:(resolve: any, reject:any)=>Promise.resolve(
          table==="session_reviews" ? {data:[{reviewer_id:"u1"}],error:null} :
          table==="profiles" ? {data:[
            {id:"u1",is_public:true,display_name:"Public Player",avatar_url:"https://example.org/player.png"},
            {id:"u2",is_public:false,display_name:"Private Player",avatar_url:"https://example.org/private.png"}
          ],error:null} :
          table==="attendance_proofs" ? {data:[],error:null} :
          {count:null,error:null}
        ).then(resolve,reject),
      };
      return q;
    })};
    const value=await getPublicMatchdayFacts(db,{id:"s1"},true);
    expect(value?.public_reviewers).toEqual([{name:"Public Player",avatar_url:"https://example.org/player.png"}]);
    const reviews=calls.find(c=>c.table==="session_reviews");
    expect(reviews?.conditions).toContainEqual(["eq","consent_public",true]);
    expect(reviews?.conditions).toContainEqual(["eq","verified_attendance",true]);
    expect(reviews?.conditions).toContainEqual(["eq","status","visible"]);
    expect(JSON.stringify(value)).not.toContain("Private Player");
  });
});
