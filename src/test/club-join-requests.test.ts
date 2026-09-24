/**
 * Asking to join a club, instead of walking in.
 *
 * `joinClub` inserted `role: 'member'` on tap, unconditionally, until
 * `clubs.is_recruiting` was given teeth. That made a club shuttable — but shut
 * and open were still the only two states. The approve/decline queue that
 * exists for PAID club plans (club_memberships, 20260616212848) had no
 * equivalent for plain membership.
 *
 * `clubs.join_policy` (20260831090000) adds the middle door, and a trigger
 * keeps `is_recruiting` — the pill every existing surface already reads — in
 * step with it, so none of that code has to change.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { JOIN_POLICIES } from "@/lib/club-join-requests.functions";

const read = (p: string) => readFileSync(resolve(process.cwd(), p), "utf8");
const sql = read("supabase/migrations/20260831090000_club_join_requests.sql");
const fns = read("src/lib/club-join-requests.functions.ts");
const clubs = read("src/lib/clubs.functions.ts");

function fnBody(src: string, name: string): string {
  const start = src.indexOf(`export const ${name} =`);
  expect(start).toBeGreaterThan(-1);
  const after = src.slice(start + 10);
  const end = after.indexOf("\nexport const ");
  return end === -1 ? after : after.slice(0, end);
}

describe("three doors, one column", () => {
  it("the policy values match the ones the UI offers", () => {
    expect(JOIN_POLICIES).toEqual(["open", "request", "closed"]);
    expect(sql).toContain("CHECK (join_policy IN ('open','request','closed'))");
  });

  it("defaults to open, so nothing changes for a club that never touches it", () => {
    expect(sql).toContain("join_policy text NOT NULL DEFAULT 'open'");
  });

  it("the column and its constraint are guarded apart, so a re-run converges", () => {
    // One combined ADD COLUMN ... CHECK is skipped whole on a re-run, so a
    // half-applied first run would leave the check missing forever.
    expect(sql).toContain("conname = 'clubs_join_policy_check'");
    expect(sql).toContain("ADD CONSTRAINT clubs_join_policy_check");
  });

  it("clubs that had already closed recruitment keep that meaning", () => {
    expect(sql).toContain("UPDATE public.clubs SET join_policy = 'closed'");
    expect(sql).toContain("WHERE is_recruiting = false AND join_policy = 'open'");
  });

  it("is_recruiting is derived, so every existing surface keeps working", () => {
    expect(sql).toContain("NEW.is_recruiting := (NEW.join_policy <> 'closed');");
    expect(sql).toContain("BEFORE INSERT OR UPDATE OF join_policy ON public.clubs");
  });

  it("a request-only club still shows as recruiting — the pill means 'you can get in'", () => {
    // The derivation is `<> 'closed'`, not `= 'open'`.
    expect(sql).not.toContain("NEW.is_recruiting := (NEW.join_policy = 'open')");
  });
});

describe("the queue", () => {
  it("allows one open request per person, but not a life sentence after a decline", () => {
    expect(sql).toContain("CREATE UNIQUE INDEX IF NOT EXISTS club_join_requests_one_open");
    expect(sql).toContain("WHERE status = 'pending'");
  });

  it("is readable only by the requester and the club's staff", () => {
    expect(sql).toContain('CREATE POLICY "club join requests read"');
    expect(sql).toMatch(
      /user_id = auth\.uid\(\)\s+OR public\.is_club_admin\(club_id, auth\.uid\(\)\)/,
    );
  });

  it("you can only ask on your own behalf", () => {
    expect(sql).toContain('CREATE POLICY "club join requests ask"');
    expect(sql).toContain("WITH CHECK (user_id = auth.uid())");
  });

  it("refuses a request from somebody who is already a member", () => {
    expect(sql).toContain("You are already a member of this club");
  });

  it("only the asker withdraws, and only staff decide", () => {
    expect(sql).toContain("Only the person who asked can withdraw a request");
    expect(sql).toContain("Only the club owner or an admin can decide a join request");
  });

  it("a settled request stays settled — asking again means a new row", () => {
    expect(sql).toContain("This request has already been settled");
  });

  it("stamps the decider rather than trusting the client to", () => {
    expect(sql).toContain("NEW.decided_by := auth.uid();");
    expect(sql).toContain("NEW.decided_at := now();");
  });

  it("approving is one transaction — never a member with no request, or the reverse", () => {
    expect(sql).toContain("CREATE OR REPLACE FUNCTION public.approve_club_join_request");
    expect(sql).toContain("INSERT INTO public.club_members (club_id, user_id, role)");
    expect(sql).toContain("UPDATE public.club_join_requests");
    expect(sql).toContain("ON CONFLICT (club_id, user_id) DO NOTHING");
  });
});

describe("joinClub still guards the direct door", () => {
  const body = fnBody(clubs, "joinClub");
  const guard = clubs.slice(clubs.indexOf("export async function assertClubOpenForJoin"), clubs.indexOf("export const joinClub"));

  it("refuses a closed club", () => {
    expect(body).toContain("await assertClubOpenForJoin(supabase, data.clubId)");
    expect(guard).toContain("CLUB_NOT_RECRUITING_MESSAGE");
  });

  it("refuses to walk past the queue of a request-only club", () => {
    expect(guard).toContain('gate.join_policy === "request"');
    expect(guard).toContain("CLUB_REQUEST_REQUIRED_MESSAGE");
    expect(clubs).toContain("This club approves new members. Send a request instead.");
  });

  it("reads the policy in the same query as the flag", () => {
    expect(guard).toContain('.select("is_recruiting, join_policy")');
  });
});

describe("the server functions", () => {
  it("refuse a request to a club that is open — there is nothing to approve", () => {
    expect(fnBody(fns, "requestToJoinClub")).toContain(
      "This club is open — you can join it directly.",
    );
  });

  it("turn the partial unique index into a sentence", () => {
    expect(fns).toContain("club_join_requests_one_open");
    expect(fns).toContain("You already have a request waiting with this club.");
  });

  it("fail closed when RLS denies the write instead of reporting success", () => {
    expect(fnBody(fns, "setClubJoinPolicy")).toContain("if (count !== 1)");
    expect(fnBody(fns, "withdrawJoinRequest")).toContain("if (count !== 1)");
  });

  it("approve goes through the transactional RPC, decline does not need to", () => {
    const body = fnBody(fns, "decideJoinRequest");
    expect(body).toContain('supabase.rpc("approve_club_join_request"');
    expect(body).toContain('status: "declined"');
  });

  it("tell the person either way, and link to the club", () => {
    const body = fnBody(fns, "decideJoinRequest");
    expect(body).toContain("You're in —");
    expect(body).toContain("declined your request");
    expect(body).toContain("`/clubs/${(req as any).club_id}`");
  });

  it("tell the club's staff when somebody asks", () => {
    expect(fnBody(fns, "requestToJoinClub")).toContain("asked to join");
  });
});

describe("the surfaces", () => {
  const page =
    read("src/routes/clubs.$clubId.tsx") +
    "\n" +
    read("src/components/clubs/detail/ClubPrimaryAction.tsx");
  const manage = read("src/routes/clubs_.$clubId.manage.tsx");
  const queue = read("src/components/clubs/ClubJoinRequests.tsx");

  it("the club page asks rather than joining, when the club says so", () => {
    expect(page).toContain('const needsRequest = !isClosed && joinPolicy === "request";');
    // The label reads "Request to join" since the CTA ladder was restyled.
    expect(page).toContain("Request to join");
  });

  it("the button says Requested instead of offering to ask twice", () => {
    expect(page).toContain('myRequest?.request?.status === "pending"');
    expect(page).toContain('"Requested"');
  });

  it("a pending request can be withdrawn from the club page", () => {
    expect(page).toContain("withdrawRequest.mutate");
  });

  it("a declined request says so, with the reason, and that you can ask again", () => {
    expect(page).toContain("You can ask again");
  });

  it("the manage console sets the policy and shows the queue", () => {
    expect(manage).toContain("Who can join");
    expect(manage).toContain("<ClubJoinRequests");
    expect(manage).toContain('(club.join_policy ?? "open") === "request"');
  });

  it("declining offers a reason the person will actually see", () => {
    expect(queue).toContain("they will see it");
  });

  it("the empty queue says what will appear there", () => {
    expect(queue).toContain("Nobody waiting. New requests land here.");
  });
});
