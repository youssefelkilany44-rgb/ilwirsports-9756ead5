// Transport recovery can return an HTTP 200 error envelope. Only an explicit
// server acknowledgement may drive the admin success toast.
export function requireOrderWriteAck<T>(result: T, expected?: { id: string; status: string }): T {
  const value = result as { ok?: unknown; fallback?: unknown; order?: { id?: unknown; status?: unknown } } | null;
  if (value?.ok !== true || value.fallback === true ||
      (expected && (value.order?.id !== expected.id || value.order?.status !== expected.status))) {
    throw new Error("Order update could not be confirmed. Refresh the order before retrying.");
  }
  return result;
}
