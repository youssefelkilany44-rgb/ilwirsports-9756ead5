import { describe, expect, it } from "vitest";
import { evaluateDmMediaPolicy, parseDmMediaPath } from "@/lib/dm-media-policy";

const threadId = "11111111-1111-4111-8111-111111111111";
const userA = "22222222-2222-4222-8222-222222222222";
const userB = "33333333-3333-4333-8333-333333333333";
const outsider = "44444444-4444-4444-8444-444444444444";
const thread = { id: threadId, user_a: userA, user_b: userB };
const path = `${threadId}/${userA}/media.png`;

describe("dm-media path contract", () => {
  it("accepts only {threadId}/{senderId}/{fileName}", () => {
    expect(parseDmMediaPath(path)).toEqual({ threadId, senderId: userA, fileName: "media.png" });
    const swapped = evaluateDmMediaPolicy({
      operation: "read",
      path: `${userA}/${threadId}/media.png`,
      userId: userA,
      thread,
    });
    expect(swapped.allowed).toBe(false);
    expect(swapped.rule).toBe("dm_media_thread_exists");
    expect(parseDmMediaPath(`${threadId}/${userA}/nested/media.png`)).toBeNull();
    expect(parseDmMediaPath(`${threadId}/${userA}/../x.png`)).toBeNull();
  });

  it("allows sender upload/read and peer participant read", () => {
    expect(
      evaluateDmMediaPolicy({ operation: "upload", path, userId: userA, thread }).allowed,
    ).toBe(true);
    expect(evaluateDmMediaPolicy({ operation: "read", path, userId: userA, thread }).allowed).toBe(
      true,
    );
    expect(evaluateDmMediaPolicy({ operation: "read", path, userId: userB, thread }).allowed).toBe(
      true,
    );
  });

  it("blocks peer writes and outsider reads", () => {
    const peerWrite = evaluateDmMediaPolicy({ operation: "upload", path, userId: userB, thread });
    expect(peerWrite.allowed).toBe(false);
    expect(peerWrite.rule).toBe("dm_media_sender_folder");
    const outsiderRead = evaluateDmMediaPolicy({
      operation: "read",
      path,
      userId: outsider,
      thread,
    });
    expect(outsiderRead.allowed).toBe(false);
    expect(outsiderRead.rule).toBe("dm_media_thread_participant");
  });

  it("matches the admin simulator matrix for sender, recipient, participant, and outsider", () => {
    const cases = [
      { role: "sender", userId: userA, upload: true, read: true },
      { role: "recipient", userId: userB, upload: false, read: true },
      { role: "thread participant", userId: userB, upload: false, read: true },
      { role: "outsider", userId: outsider, upload: false, read: false },
    ];

    for (const c of cases) {
      expect(
        evaluateDmMediaPolicy({ operation: "upload", path, userId: c.userId, thread }).allowed,
        `${c.role} upload`,
      ).toBe(c.upload);
      expect(
        evaluateDmMediaPolicy({ operation: "read", path, userId: c.userId, thread }).allowed,
        `${c.role} read`,
      ).toBe(c.read);
    }
  });
});
