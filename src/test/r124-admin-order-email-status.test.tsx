// @vitest-environment happy-dom
import React from "react";
import {cleanup,render,screen,fireEvent,waitFor,within} from "@testing-library/react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {OrderEmailStatus,type OrderEmailJob} from "@/components/admin/OrderEmailStatus";
import {OrderNotes} from "@/components/admin/OrderDetailNotes";
afterEach(cleanup);
const job=(id:string,status:string,extra:Partial<OrderEmailJob>={}):OrderEmailJob=>({id,kind:"buyer_receipt",status,attempts:1,created_at:"2026-11-28T12:00:00Z",...extra});
const props=()=>({delivery:{state:"ready",jobs:[] as OrderEmailJob[]},orderStatus:"paid",isGuest:false,isFetching:false,checkedAt:0,onRefresh:vi.fn<()=>Promise<"ready"|"unavailable">>().mockResolvedValue("ready"),onRetry:vi.fn(),retryPending:false});
describe("merchant order email status",()=>{
  it("gives a real refresh outcome and prevents overlapping requests",async()=>{
    let resolve!:(v:"ready")=>void;
    const p=props();p.onRefresh.mockReturnValue(new Promise(r=>{resolve=r;}));
    render(<OrderEmailStatus {...p}/>);
    fireEvent.click(screen.getByRole("button",{name:"Refresh status"}));
    const checking=screen.getByRole("button",{name:"Checking status…"}) as HTMLButtonElement;
    expect(checking.disabled).toBe(true);
    expect(checking.getAttribute("aria-busy")).toBe("true");
    fireEvent.click(checking);
    expect(p.onRefresh).toHaveBeenCalledTimes(1);
    resolve("ready");
    await screen.findByText("Email status refreshed.");
    expect((screen.getByRole("button",{name:"Refresh status"}) as HTMLButtonElement).disabled).toBe(false);
  });
  it("shows unavailability without implying that no email was sent",async()=>{
    const p=props();p.delivery={state:"unavailable",jobs:[]};p.onRefresh.mockResolvedValue("unavailable");
    render(<OrderEmailStatus {...p}/>);
    expect(screen.getByText(/This does not prove that no emails were sent/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button",{name:"Refresh status"}));
    await screen.findByText("Email status is unavailable. Try refreshing again.");
    expect(screen.queryByText("Email status refreshed.")).toBeNull();
  });
  it("reports errors and permits another refresh",async()=>{
    const p=props();p.onRefresh.mockRejectedValueOnce(Error("private provider error")).mockResolvedValueOnce("ready");
    render(<OrderEmailStatus {...p}/>);
    fireEvent.click(screen.getByRole("button",{name:"Refresh status"}));
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't refresh email status");
    expect(screen.queryByText(/private provider error/)).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Refresh status"}));
    await screen.findByText("Email status refreshed.");
  });
  it("distinguishes known outbox states and does not invent message delivery",()=>{
    const p=props();p.delivery.jobs=[
      job("q","queued",{next_attempt_at:"2026-11-28T13:00:00Z"}),
      job("s","sending"),
      job("a","accepted"),
      job("x","suppressed",{last_error:"guest_welcome_suppressed_after_receipt"}),
      job("f","failed",{last_error:"SECRET_RAW_PROVIDER_PAYLOAD"}),
      job("u","delivered"),
      job("p","constructor"),
    ];
    render(<OrderEmailStatus {...p} isGuest checkedAt={Date.parse("2026-11-28T14:00:00Z")}/>);
    for(const name of ["Queued","Sending","Provider accepted","Suppressed","Failed"])expect(screen.getByText(name,{exact:true})).toBeTruthy();
    expect(screen.getAllByText("Status unverified")).toHaveLength(2);
    expect(screen.getByText(/Inbox delivery is not confirmed/)).toBeTruthy();
    expect(screen.getByText(/follow-up sign-in message was suppressed/)).toBeTruthy();
    expect(screen.queryByText(/SECRET_RAW_PROVIDER_PAYLOAD/)).toBeNull();
    expect(screen.getByText(/Next scheduled attempt/)).toBeTruthy();
    expect(screen.getByText(/Last order check:/).querySelector("time")?.getAttribute("datetime")).toBe("2026-11-28T14:00:00.000Z");
    const retry=screen.getByRole("button",{name:"Retry email"});fireEvent.click(retry);
    expect(p.onRetry).toHaveBeenCalledExactlyOnceWith("f");
  });
  it("shows polling activity and does not allow another manual refresh or email retry",()=>{
    const p=props();p.delivery.jobs=[job("f","failed")];
    render(<OrderEmailStatus {...p} isFetching/>);
    expect((screen.getByRole("button",{name:"Checking status…"}) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button",{name:"Retry email"}) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("Checking the latest order email records…")).toBeTruthy();
  });
  it("explains internal vs customer-visible notes and labels recorded visibility",()=>{
    const add=vi.fn().mockResolvedValue({});
    render(<OrderNotes notes={[
      {id:"a",body:"Private packing instruction",is_internal:true,author_name:"Staff",created_at:"2026-11-28T12:00:00Z"},
      {id:"b",body:"Public order update",is_internal:false,author_name:"Staff",created_at:"2026-11-28T12:00:00Z"}
    ]} onAdd={add} pending={false}/>);
    expect(screen.getByText(/Internal notes are for authorized staff only/)).toBeTruthy();
    expect(within(screen.getByText("Private packing instruction").closest("li")!).getByText(/Staff only/)).toBeTruthy();
    expect(within(screen.getByText("Public order update").closest("li")!).getByText(/Customer-visible/)).toBeTruthy();
    expect((screen.getByRole("checkbox",{name:"Internal only"}) as HTMLInputElement).checked).toBe(true);
  });
});
