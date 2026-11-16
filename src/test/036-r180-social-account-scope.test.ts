import { describe, expect, it } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { peopleSuggestionsQueryKey } from "@/lib/people-suggestions-cache";

const suggestions = readFileSync("src/components/social/PeopleYouMightKnowRail.tsx","utf8");
const requests = readFileSync("src/components/social/FriendRequestsCard.tsx","utf8");

describe("Spec036 R180 A181 social suggestions account isolation",()=>{
  const A="00000000-0000-4000-8000-000000000111";
  const B="00000000-0000-4000-8000-000000000112";
  it("keys suggestions to account identity; same account stable, different account isolated",()=>{
    expect(peopleSuggestionsQueryKey(A)).toEqual(["people-you-might-know",A]);
    expect(peopleSuggestionsQueryKey(B)).not.toEqual(peopleSuggestionsQueryKey(A));
    expect(peopleSuggestionsQueryKey(A)).toEqual(peopleSuggestionsQueryKey(A));
  });
  it("cannot show account A's query cache as account B's suggestion list",()=>{
    const client = new QueryClient();
    client.setQueryData(peopleSuggestionsQueryKey(A),[{user_id:"sensitive-A"}]);
    expect(client.getQueryData(peopleSuggestionsQueryKey(B))).toBeUndefined();
    client.setQueryData(peopleSuggestionsQueryKey(B),[{user_id:"B-only"}]);
    expect(client.getQueryData(peopleSuggestionsQueryKey(A))).toEqual([{user_id:"sensitive-A"}]);
    expect(client.getQueryData(peopleSuggestionsQueryKey(B))).toEqual([{user_id:"B-only"}]);
    client.clear();
  });
  it("unmounts per-user local requested/dismissed state when identity changes or logs out",()=>{
    expect(suggestions).toContain('if (!uid) return null;');
    expect(suggestions).toContain('<PeopleYouMightKnowForUser key={uid} uid={uid} />');
    expect(suggestions).toContain('const [dismissed, setDismissed] = useState<Set<string>>');
    expect(suggestions).toContain('const [outcomes, setOutcomes] = useState<Record<string, "pending" | "accepted">>');
  });
  it("bounds both suggestions read and connect mutation to the authenticated actor",()=>{
    expect(suggestions).toContain('queryKey: peopleSuggestionsQueryKey(uid)');
    expect(suggestions).toContain('readForActor(uid, () => fetchSuggested())');
    expect(suggestions).toContain('readForActor(uid, () => requestFn({ data: { userId } }))');
    expect(suggestions).not.toContain('queryKey: ["people-you-might-know"]');
    expect(suggestions).toContain('userMessage(e, "Couldn\'t send friend request")');
    expect(suggestions).toContain('result?.status !== "pending" && result?.status !== "accepted"');
    expect(suggestions).toContain('status === "accepted" ? "Connected" : "Request sent"');
  });
  it("request-accept flow invalidates only own suggestions and presents named 44px actions",()=>{
    expect(requests).toContain('peopleSuggestionsQueryKey(uid)');
    expect(requests).toContain('h-11 w-11 place-items-center rounded-full');
    expect(requests).toContain('h-11 min-w-11 place-items-center rounded-full');
    expect(requests).toContain('Decline friend request from');
    expect(requests).toContain('Accept friend request from');
    expect(suggestions).toContain('Send friend request to');
    expect(suggestions).toContain('Dismiss suggestion for');
  });
});
