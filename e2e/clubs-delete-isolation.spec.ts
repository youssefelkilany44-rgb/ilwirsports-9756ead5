import { expect, request, test, type APIRequestContext } from "@playwright/test";

const BACKEND_URL = process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL;
const PUBLIC_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY ?? process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

type TestUser = { id: string; email: string; password: string };

async function provisionUser(adminApi: APIRequestContext, label: string): Promise<TestUser> {
  const nonce = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-club-${label}-${nonce}@ilwirsports.app`;
  const password = `ClubIso!${nonce}`;
  const res = await adminApi.post("/auth/v1/admin/users", {
    data: { email, password, email_confirm: true, user_metadata: { e2e: true, label } },
  });
  expect(res.ok(), `create ${label} user failed: ${await res.text()}`).toBeTruthy();
  const body = await res.json();
  return { id: body.id ?? body.user?.id, email, password };
}

async function signIn(user: TestUser) {
  const api = await request.newContext({
    baseURL: BACKEND_URL,
    extraHTTPHeaders: { apikey: PUBLIC_KEY! },
  });
  const res = await api.post("/auth/v1/token?grant_type=password", {
    data: { email: user.email, password: user.password },
  });
  expect(res.ok(), `sign-in failed for ${user.email}: ${await res.text()}`).toBeTruthy();
  return (await res.json()).access_token as string;
}

test.describe("clubs delete isolation", () => {
  test.skip(!BACKEND_URL || !PUBLIC_KEY || !SERVICE_KEY, "Missing backend E2E env vars");

  test("multiple users can delete only their own clubs without cross-user data loss", async () => {
    const adminApi = await request.newContext({
      baseURL: BACKEND_URL,
      extraHTTPHeaders: { apikey: SERVICE_KEY!, Authorization: `Bearer ${SERVICE_KEY}` },
    });

    const userA = await provisionUser(adminApi, "owner-a");
    const userB = await provisionUser(adminApi, "owner-b");
    const createdClubIds: string[] = [];
    const createdUserIds = [userA.id, userB.id];

    try {
      const seed = await adminApi.post("/rest/v1/clubs", {
        headers: { Prefer: "return=representation", "Content-Type": "application/json" },
        data: [
          { owner_id: userA.id, slug: `a-one-${Date.now()}`, name: "A One" },
          { owner_id: userA.id, slug: `a-two-${Date.now()}`, name: "A Two" },
          { owner_id: userB.id, slug: `b-one-${Date.now()}`, name: "B One" },
          { owner_id: userB.id, slug: `b-two-${Date.now()}`, name: "B Two" },
        ],
      });
      expect(seed.ok(), `club seed failed: ${await seed.text()}`).toBeTruthy();
      const clubs = await seed.json();
      createdClubIds.push(...clubs.map((c: { id: string }) => c.id));
      const [aOne, aTwo, bOne, bTwo] = clubs;

      const tokenA = await signIn(userA);
      const userApiA = await request.newContext({
        baseURL: BACKEND_URL,
        extraHTTPHeaders: { apikey: PUBLIC_KEY!, Authorization: `Bearer ${tokenA}` },
      });

      const forbidden = await userApiA.delete(`/rest/v1/clubs?id=eq.${bOne.id}`);
      expect(
        forbidden.status(),
        `owner A must not delete owner B club: ${await forbidden.text()}`,
      ).toBeGreaterThanOrEqual(400);

      const ownDelete = await userApiA.delete(
        `/rest/v1/clubs?id=eq.${aOne.id}&owner_id=eq.${userA.id}`,
      );
      expect(
        ownDelete.status(),
        `owner A own delete failed: ${await ownDelete.text()}`,
      ).toBeLessThan(300);

      const check = await adminApi.get(
        `/rest/v1/clubs?id=in.(${[aOne.id, aTwo.id, bOne.id, bTwo.id].join(",")})&select=id,owner_id,name`,
      );
      expect(check.ok(), `club check failed: ${await check.text()}`).toBeTruthy();
      const remaining = await check.json();
      expect(remaining.map((c: { id: string }) => c.id).sort()).toEqual(
        [aTwo.id, bOne.id, bTwo.id].sort(),
      );
    } finally {
      if (createdClubIds.length) {
        await adminApi.delete(`/rest/v1/clubs?id=in.(${createdClubIds.join(",")})`);
      }
      for (const id of createdUserIds) {
        await adminApi.delete(`/auth/v1/admin/users/${id}`);
      }
      await adminApi.dispose();
    }
  });
});
