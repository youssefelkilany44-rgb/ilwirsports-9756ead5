import { describe, expect, it } from "vitest";
import { readStoreAnalyticsRegisteredEmails } from "@/lib/store-analytics-registered-emails";

describe("registered user lookup for store analytics", () => {
  it("reads every auth page and normalizes emails without returning user records", async () => {
    const users = Array.from({ length: 1001 }, (_, index) => ({
      id: `auth-user-${index}`,
      email: `user-${index}@example.test`,
    }));
    users[1000].email = "  Guest@Example.test  ";
    const requestedPages: number[] = [];

    const emails = await readStoreAnalyticsRegisteredEmails((page, perPage) => {
      requestedPages.push(page);
      const from = (page - 1) * perPage;
      return Promise.resolve({
        data: { users: users.slice(from, from + perPage), total: users.length },
        error: null,
      });
    });

    expect(requestedPages).toEqual([1, 2]);
    expect(emails.size).toBe(1001);
    expect(emails.has("guest@example.test")).toBe(true);
    expect([...emails].some((email) => email.includes("  "))).toBe(false);
  });

  it("continues through full pages even when auth omits its total count", async () => {
    const users = Array.from({ length: 1001 }, (_, index) => ({
      id: `auth-user-${index}`,
      email: `user-${index}@example.test`,
    }));
    const requestedPages: number[] = [];

    const emails = await readStoreAnalyticsRegisteredEmails((page, perPage) => {
      requestedPages.push(page);
      const from = (page - 1) * perPage;
      return Promise.resolve({
        data: { users: users.slice(from, from + perPage) },
        error: null,
      });
    });

    expect(requestedPages).toEqual([1, 2, 3]);
    expect(emails.size).toBe(1001);
  });

  it("rejects a later page failure instead of returning the first page as complete", async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `auth-user-${index}`,
      email: `user-${index}@example.test`,
    }));
    const requestedPages: number[] = [];
    const failure = await readStoreAnalyticsRegisteredEmails((page) => {
      requestedPages.push(page);
      if (page === 1) {
        return Promise.resolve({
          data: { users: firstPage, total: 1001 },
          error: null,
        });
      }
      return Promise.resolve({
        data: { users: [] },
        error: { message: "private-user@example.test page read failed" },
      });
    }).catch((error: unknown) => error);

    expect(requestedPages).toEqual([1, 2]);
    expect(failure).toBeInstanceOf(Error);
    expect(failure instanceof Error ? failure.message : String(failure)).toMatch(
      /registered-user directory unavailable/i,
    );
    expect(failure instanceof Error ? failure.message : String(failure)).not.toContain(
      "private-user@example.test",
    );
  });

  it("rejects an unreadable auth page without copying provider details into the error", async () => {
    const privateEmail = "private-user@example.test";
    const failure = await readStoreAnalyticsRegisteredEmails(() =>
      Promise.resolve({
        data: { users: [] },
        error: { message: `request for ${privateEmail} failed` },
      }),
    ).catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(Error);
    const failureMessage = failure instanceof Error ? failure.message : String(failure);
    expect(failureMessage).toMatch(/registered-user directory unavailable/i);
    expect(failureMessage).not.toContain(privateEmail);
  });
});
