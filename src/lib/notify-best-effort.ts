/**
 * One rule for every admin mutation in the store lane:
 * the database write above is already committed, so a failed customer
 * notification degrades to a server log — never to a 500 that pretends the
 * mutation did not happen. (S-A01 class: the next "Something went wrong" on
 * a paid order must not come from a push pipeline.)
 *
 * Returns true when the notification row was accepted, false when skipped
 * (guest orders carry no user to notify) or when the RPC failed.
 */
export interface NotifyAdminLike {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<unknown>;
}

export async function notifyCustomerBestEffort(
  admin: NotifyAdminLike,
  args: {
    userId: string | null | undefined;
    type: string;
    title: string;
    body: string;
    link: string;
    logTag: string;
  },
): Promise<boolean> {
  if (!args.userId) return false;
  try {
    const result = await admin.rpc("create_notification", {
      _user_id: args.userId,
      _type: args.type,
      _title: args.title,
      _body: args.body,
      _link: args.link,
    });

    // Supabase transports database failures as a resolved `{ error }` result;
    // they do not reject the promise. Treat that shape as failure as well so
    // callers never record a false notification success.
    if (
      result &&
      typeof result === "object" &&
      "error" in result &&
      result.error
    ) {
      throw result.error;
    }
    return true;
  } catch (rpcErr) {
    console.error(`Non-fatal [${args.logTag}]: create_notification failed`, rpcErr);
    return false;
  }
}
