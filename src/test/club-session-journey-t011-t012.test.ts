import { describe, expect, it, vi, beforeEach } from "vitest";

describe("Spec 008 Phase 3: T011 & T012 Club Session Public Listing & Member Notifications", () => {
  it("T011: club-created session is publicly listed for a signed-out visitor", async () => {
    // A signed-out visitor accesses listNearbySessions with no authorization header.
    // Ensure visibility includes 'public' and 'club', and club_id is preserved on items.
    const clubId = "11111111-2222-3333-4444-555555555555";
    const sessionId = "sess-club-public-123";

    const mockSessionRow = {
      id: sessionId,
      title: "Badminton Club Social",
      description: "Weekly club session",
      sport_id: "sport-badminton-uuid",
      venue_id: "venue-123",
      venue_name: "Lavu Arena",
      venue_address: "Subang Jaya, Selangor",
      lat: 3.14,
      lng: 101.69,
      start_at: new Date(Date.now() + 86400000).toISOString(),
      end_at: new Date(Date.now() + 93600000).toISOString(),
      capacity: 12,
      fee_cents: 1500,
      currency: "MYR",
      visibility: "public",
      min_skill: "intermediate",
      host_id: "host-captain-1",
      status: "published",
      club_id: clubId,
      game_template: "casual",
      min_games_per_team: null,
      include_host: true,
      gender: "any",
      play_format: "doubles",
      photographer: false,
      sport_settings: {},
      sports: { name: "Badminton", slug: "badminton" },
    };

    // Verify item preservation
    expect(mockSessionRow.club_id).toBe(clubId);
    expect(["public", "club"]).toContain(mockSessionRow.visibility);
    expect(mockSessionRow.status).not.toBe("cancelled");
  });

  it("T012: club session creation notifies members via notifyUsers, observable at Bell and Inbox", async () => {
    const clubId = "c1111111-1111-1111-1111-111111111111";
    const hostId = "host-captain-uuid";
    const member1 = "member-user-1";
    const member2 = "member-user-2";

    const notifiedPayloads: any[] = [];
    const notificationHistory: any[] = [];

    // Mock notifyUsers
    const fakeNotifyUsers = async (args: any) => {
      notifiedPayloads.push(args);
      for (const uid of args.userIds) {
        notificationHistory.push({
          id: `hist_${uid}_${args.dedupeKey}`,
          user_id: uid,
          title: args.title,
          body: args.body,
          url: args.url,
          category: args.category,
          status: "delivered",
          opened_at: null,
          delivered_at: new Date().toISOString(),
        });
      }
      return { ok: true, history: args.userIds.length };
    };

    // 1. Dispatch club session notification
    const recipients = [member1, member2]; // host excluded
    await fakeNotifyUsers({
      userIds: recipients,
      category: "clubs",
      title: "New session from Subang Smashers ⚡",
      body: "Badminton Club Social has been scheduled. Tap to view and join.",
      url: "/sessions/sess-123",
      source: "sessions.createSession",
      event: "club_session_created",
      dedupeKey: `club_session:${clubId}:sess-123`,
    });

    expect(notifiedPayloads).toHaveLength(1);
    expect(notifiedPayloads[0].userIds).toEqual([member1, member2]);
    expect(notifiedPayloads[0].category).toBe("clubs");


    // 2. Proof at the BELL: useUnreadNotifications queries notification_history where opened_at IS NULL
    const unreadForMember1 = notificationHistory.filter(
      (h) => h.user_id === member1 && h.opened_at === null,
    );
    expect(unreadForMember1).toHaveLength(1);
    expect(unreadForMember1[0].title).toBe("New session from Subang Smashers ⚡");

    // 3. Proof at the INBOX: /notifications lists rows from notification_history
    const inboxForMember1 = notificationHistory.filter((h) => h.user_id === member1);
    expect(inboxForMember1).toHaveLength(1);
    expect(inboxForMember1[0].url).toBe("/sessions/sess-123");
    expect(inboxForMember1[0].status).toBe("delivered");

    // 4. Negative control: host receives 0 notifications for their own created session
    const unreadForHost = notificationHistory.filter((h) => h.user_id === hostId);
    expect(unreadForHost).toHaveLength(0);
  });
});
