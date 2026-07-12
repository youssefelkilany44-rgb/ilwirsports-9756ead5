export type DmMediaOperation = "upload" | "read" | "update" | "delete";

export type DmMediaPath = {
  threadId: string;
  senderId: string;
  fileName: string;
};

export type DmThreadParticipants = {
  id: string;
  user_a: string;
  user_b: string;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseDmMediaPath(path: string | null | undefined): DmMediaPath | null {
  if (!path || path.length > 512 || path.startsWith("/") || path.includes("..")) return null;
  const parts = path.split("/");
  if (parts.length !== 3) return null;
  const [threadId, senderId, fileName] = parts;
  if (!UUID_RE.test(threadId) || !UUID_RE.test(senderId) || !fileName) return null;
  if (!/^[a-zA-Z0-9._-]+$/.test(fileName)) return null;
  return { threadId, senderId, fileName };
}

export function evaluateDmMediaPolicy(args: {
  operation: DmMediaOperation;
  path: string;
  userId: string;
  thread: DmThreadParticipants | null;
}): { allowed: boolean; rule: string; reason: string } {
  const parsed = parseDmMediaPath(args.path);
  if (!parsed) {
    return {
      allowed: false,
      rule: "dm_media_path_layout",
      reason: "Path must be {threadId}/{senderId}/{fileName}.",
    };
  }
  if (!args.thread || args.thread.id !== parsed.threadId) {
    return {
      allowed: false,
      rule: "dm_media_thread_exists",
      reason: "Thread folder does not match an existing DM thread.",
    };
  }
  const participant = args.userId === args.thread.user_a || args.userId === args.thread.user_b;
  if (!participant) {
    return {
      allowed: false,
      rule: "dm_media_thread_participant",
      reason: "Only thread participants can read DM media.",
    };
  }
  if (["upload", "update", "delete"].includes(args.operation) && parsed.senderId !== args.userId) {
    return {
      allowed: false,
      rule: "dm_media_sender_folder",
      reason: "Writers must use their own sender folder inside the thread.",
    };
  }
  return {
    allowed: true,
    rule: `dm_media_${args.operation}`,
    reason: "Allowed by the dm-media path and participant contract.",
  };
}
