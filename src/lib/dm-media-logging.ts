import { reportClientError } from "@/lib/error-reporter";
import { parseDmMediaPath, type DmMediaOperation } from "@/lib/dm-media-policy";

type DmMediaFailureArgs = {
  operation: DmMediaOperation;
  path: string | null | undefined;
  userId?: string | null;
  threadId?: string | null;
  rule?: string;
  error: unknown;
};

export async function reportDmMediaFailure(args: DmMediaFailureArgs): Promise<void> {
  const message =
    args.error instanceof Error
      ? args.error.message
      : String(args.error ?? "Unknown dm-media failure");
  const parsed = parseDmMediaPath(args.path);
  await reportClientError({
    source: "dm-media-storage",
    message: `[${args.operation}] ${message}`.slice(0, 2000),
    context: {
      bucket: "dm-media",
      operation: args.operation,
      path: args.path ?? null,
      rule: args.rule ?? (parsed ? "storage_rls_or_signed_url" : "dm_media_path_layout"),
      userId: args.userId ?? null,
      threadId: args.threadId ?? parsed?.threadId ?? null,
      senderId: parsed?.senderId ?? null,
    },
  });
}
