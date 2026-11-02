type StoreAnalyticsAuthUser = {
  id: string;
  email?: string | null;
};

type StoreAnalyticsAuthPage = {
  data: { users: StoreAnalyticsAuthUser[]; total?: number } | null;
  error: { message: string } | null;
};

type ListUsersPage = (page: number, perPage: number) => PromiseLike<StoreAnalyticsAuthPage>;

const USERS_PER_PAGE = 1000;
const MAX_USER_PAGES = 1_001;

/** Read every auth-user page before returning emails for conversion counts. */
export async function readStoreAnalyticsRegisteredEmails(
  listUsersPage: ListUsersPage,
): Promise<Set<string>> {
  const userIds = new Set<string>();
  const emails = new Set<string>();
  let expectedTotal: number | null = null;

  for (let page = 1; page <= MAX_USER_PAGES; page++) {
    const result = await listUsersPage(page, USERS_PER_PAGE);
    if (result.error) {
      throw new Error(`Registered-user directory unavailable on page ${page}.`);
    }

    const users = result.data?.users;
    if (!Array.isArray(users)) {
      throw new Error(`Registered-user page ${page} returned no user list.`);
    }
    if (users.length > USERS_PER_PAGE) {
      throw new Error(`Registered-user page ${page} exceeded its requested page size.`);
    }

    const total = result.data?.total;
    if (total != null && (!Number.isSafeInteger(total) || total < 0)) {
      throw new Error(`Registered-user page ${page} returned an invalid total count.`);
    }
    // auth-js reports zero when GoTrue omits pagination links; only a positive total is usable.
    if (typeof total === "number" && total > 0) {
      if (expectedTotal !== null && total !== expectedTotal) {
        throw new Error("Registered-user total changed while pages were being read.");
      }
      expectedTotal = total;
    }

    if (users.length === 0) {
      if (expectedTotal !== null && userIds.size !== expectedTotal) {
        throw new Error("Registered-user pagination ended before its advertised total.");
      }
      return emails;
    }

    for (const user of users) {
      const id = user?.id?.trim().toLowerCase();
      if (!id) throw new Error(`Registered-user page ${page} returned a user without an ID.`);
      if (userIds.has(id)) {
        throw new Error("Registered-user pagination returned a duplicate row.");
      }
      userIds.add(id);

      const email = user.email?.trim().toLowerCase();
      if (email) emails.add(email);
    }

    if (expectedTotal !== null) {
      if (userIds.size > expectedTotal) {
        throw new Error("Registered-user pagination exceeded its advertised total.");
      }
      if (userIds.size === expectedTotal) return emails;
    }
  }

  throw new Error(`Registered-user pagination exceeded ${MAX_USER_PAGES} pages.`);
}
