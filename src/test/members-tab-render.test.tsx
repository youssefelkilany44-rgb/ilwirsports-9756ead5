/**
 * Render-level Members tab pill test.
 * Mounts the extracted <MembershipRow/> with a RQ + Supabase mock harness
 * and asserts the DOM transitions from approve/reject actions → status pill
 * after the mutation + invalidate cycle, without booting the full route.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, act, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { MembershipRow } from "@/components/clubs/MembershipRow";

type Member = {
  id: string;
  user_id: string;
  status: string;
  payment_method?: string;
  payment_ref?: string;
  profile?: { display_name?: string };
  plan?: { name: string; fee_cents: number; currency: string };
};

function makeSupabaseMock(initial: Member[]) {
  let rows = [...initial];
  return {
    async list() {
      return { data: rows, error: null };
    },
    async update(id: string, patch: Partial<Member>) {
      rows = rows.map((r) => (r.id === id ? { ...r, ...patch } : r));
      return { data: null, error: null };
    },
  };
}

function MembersList({
  supa,
  clubId,
  onApprove,
  onReject,
}: {
  supa: ReturnType<typeof makeSupabaseMock>;
  clubId: string;
  onApprove: (id: string) => void;
  onReject: (id: string) => void;
}) {
  const q = useQuery({
    queryKey: ["club-members", clubId],
    queryFn: async () => (await supa.list()).data!,
  });
  if (!q.data) return <div>loading</div>;
  return (
    <ul>
      {q.data.map((m) => (
        <MembershipRow key={m.id} m={m} onApprove={onApprove} onReject={onReject} />
      ))}
    </ul>
  );
}

beforeEach(() => cleanup());

describe("Members tab render-level pill transition", () => {
  function harness(initialStatus: string) {
    const supa = makeSupabaseMock([
      {
        id: "m1",
        user_id: "u1",
        status: initialStatus,
        payment_method: "duitnow_receipt",
        payment_ref: "ABC123",
        profile: { display_name: "Yusuf" },
        plan: { name: "Monthly", fee_cents: 1000, currency: "MYR" },
      },
    ]);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    const onApprove = async (id: string) => {
      await supa.update(id, { status: "active" });
      await qc.invalidateQueries({ queryKey: ["club-members", "club-1"] });
    };
    const onReject = async (id: string) => {
      await supa.update(id, { status: "rejected" });
      await qc.invalidateQueries({ queryKey: ["club-members", "club-1"] });
    };
    const utils = render(
      <QueryClientProvider client={qc}>
        <MembersList
          supa={supa}
          clubId="club-1"
          onApprove={onApprove}
          onReject={onReject}
        />
      </QueryClientProvider>,
    );
    return { ...utils, qc };
  }

  async function flush() {
    // let useQuery resolve + re-render
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("pending_payment renders inline Approve/Reject; approving flips to 'active' pill", async () => {
    harness("pending_payment");
    await flush();

    expect(screen.getByLabelText("Approve")).toBeTruthy();
    expect(screen.getByLabelText("Reject")).toBeTruthy();
    expect(screen.queryByTestId("membership-pill-m1")).toBeNull();

    await act(async () => {
      screen.getByLabelText("Approve").click();
    });
    await flush();

    const pill = screen.getByTestId("membership-pill-m1");
    expect(pill.textContent).toBe("active");
    expect(screen.queryByLabelText("Approve")).toBeNull();
  });

  it("rejecting a pending row flips to 'rejected' pill immediately", async () => {
    harness("pending_payment");
    await flush();
    expect(screen.getByLabelText("Reject")).toBeTruthy();

    await act(async () => {
      screen.getByLabelText("Reject").click();
    });
    await flush();

    expect(screen.getByTestId("membership-pill-m1").textContent).toBe("rejected");
    expect(screen.queryByLabelText("Reject")).toBeNull();
  });

  it("non-pending row renders the status pill, not actions", async () => {
    harness("expired");
    await flush();
    expect(screen.queryByLabelText("Approve")).toBeNull();
    expect(screen.getByTestId("membership-pill-m1").textContent).toBe("expired");
  });
});
