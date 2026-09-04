/**
 * Audit tool for S-X22: Misclassified directory rows.
 *
 * Identifies clubs marked as listing_kind = 'directory' (or null)
 * that have active signals:
 * 1. Members other than the owner (role != 'owner' or non-creator member)
 * 2. Scheduled sessions (sessions.club_id)
 * 3. Club announcements (club_announcements.club_id)
 *
 * Run:
 *   node scripts/audit-misclassified-directory-clubs.mjs
 *   node scripts/audit-misclassified-directory-clubs.mjs --test-controls
 */

export function findMisclassifiedClubs(clubs, memberships = [], sessions = [], announcements = []) {
  const misclassified = [];

  for (const club of clubs) {
    const isDirectory = (club.listing_kind ?? "directory") !== "community";
    if (!isDirectory) continue;

    const clubMembers = memberships.filter((m) => m.club_id === club.id);
    const nonOwnerMembers = clubMembers.filter((m) => m.role !== "owner" && m.user_id !== club.owner_id);
    const clubSessions = sessions.filter((s) => s.club_id === club.id);
    const clubAnnouncements = announcements.filter((a) => a.club_id === club.id);

    const reasons = [];
    if (nonOwnerMembers.length > 0) {
      reasons.push(`${nonOwnerMembers.length} non-owner member(s)`);
    }
    if (clubSessions.length > 0) {
      reasons.push(`${clubSessions.length} session(s)`);
    }
    if (clubAnnouncements.length > 0) {
      reasons.push(`${clubAnnouncements.length} announcement(s)`);
    }

    if (reasons.length > 0) {
      misclassified.push({
        id: club.id,
        name: club.name,
        owner_id: club.owner_id,
        listing_kind: club.listing_kind,
        reasons,
      });
    }
  }

  return misclassified;
}

if (process.argv.includes("--test-controls")) {
  console.log("Running negative controls for misclassified directory audit...");
  
  // Test case 1: Passive seeded hub (only owner, no sessions, no announcements)
  const passiveHub = { id: "hub-1", name: "Passive Hub", owner_id: "owner-1", listing_kind: "directory" };
  const passiveHubMems = [{ club_id: "hub-1", user_id: "owner-1", role: "owner" }];
  const res1 = findMisclassifiedClubs([passiveHub], passiveHubMems, [], []);
  if (res1.length !== 0) {
    console.error("❌ Negative control failed: passive hub was falsely flagged!");
    process.exit(1);
  }

  // Test case 2: Directory hub that has non-owner member
  const activeHub = { id: "hub-2", name: "Active Community Misclassified", owner_id: "owner-1", listing_kind: "directory" };
  const activeHubMems = [
    { club_id: "hub-2", user_id: "owner-1", role: "owner" },
    { club_id: "hub-2", user_id: "player-2", role: "member" },
  ];
  const res2 = findMisclassifiedClubs([activeHub], activeHubMems, [], []);
  if (res2.length !== 1 || res2[0].id !== "hub-2") {
    console.error("❌ Negative control failed: active directory hub with members was NOT flagged!");
    process.exit(1);
  }

  // Test case 3: Directory hub that has sessions
  const sessionHub = { id: "hub-3", name: "Hub With Sessions", owner_id: "owner-1", listing_kind: "directory" };
  const hubSessions = [{ id: "sess-1", club_id: "hub-3", title: "Sunday Badminton" }];
  const res3 = findMisclassifiedClubs([sessionHub], [], hubSessions, []);
  if (res3.length !== 1 || res3[0].id !== "hub-3") {
    console.error("❌ Negative control failed: directory hub with sessions was NOT flagged!");
    process.exit(1);
  }

  console.log("✅ All negative controls passed successfully.");
  process.exit(0);
}
