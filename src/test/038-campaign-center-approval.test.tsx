import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
const s=vi.hoisted(()=>({search:{recipientId:"00000000-0000-4000-8000-000000000002"} as any,create:vi.fn(),update:vi.fn(),dispatch:vi.fn(),refetch:vi.fn(),review:vi.fn()}));
vi.mock("@tanstack/react-router",()=>({createFileRoute:()=> (options:any)=>({...options,useSearch:()=>s.search}),Link:({children,...p}:any)=><a href={p.to}>{children}</a>}));
vi.mock("@tanstack/react-start",()=>({useServerFn:(fn:unknown)=>fn}));
vi.mock("@tanstack/react-query",()=>({useQuery:({queryKey}:any)=>queryKey[0]==="campaigns-drafts"?{data:{campaigns:[]},isLoading:false,isError:false,refetch:s.refetch}:{data:{ready:true}}}));
vi.mock("@/lib/campaigns.functions",()=>({previewAudienceCount:vi.fn(),dispatchCampaignNow:s.dispatch,createCampaign:s.create,updateCampaign:s.update,deleteCampaign:vi.fn(),listMonitoring:vi.fn(),sendTestCampaign:vi.fn()}));
vi.mock("@/lib/fcm.functions",()=>({getFcmStatus:vi.fn()}));
vi.mock("@/components/admin/AdminTabGuide",()=>({AdminTabGuide:()=>null}));
vi.mock("@/components/admin/MarketingEmailCampaignPanel",()=>({MarketingEmailCampaignPanel:()=>null}));
vi.mock("@/components/admin/PushCampaignApprovalReview",()=>({PushCampaignApprovalReview:(p:any)=>{s.review(p);return <div data-testid="push-review">Review saved campaign</div>;}}));
vi.mock("@/lib/deep-link",()=>({ALL_DEEP_LINK_TYPES:["store","notifications"],resolveDeepLink:()=>({path:"/store"})}));
vi.mock("sonner",()=>({toast:{error:vi.fn(),success:vi.fn(),warning:vi.fn()}}));
import {Route} from "@/routes/admin.notifications.campaigns";
beforeEach(()=>{vi.clearAllMocks();s.create.mockResolvedValue({id:"00000000-0000-4000-8000-000000000003",status:"draft"});s.refetch.mockResolvedValue({});});
afterEach(cleanup);
function compose(){const Component=(Route as any).component;const result=render(<Component/>);fireEvent.change(screen.getByPlaceholderText("Title (max 80 chars)"),{target:{value:"Training update"}});fireEvent.change(screen.getByPlaceholderText("Body (max 240 chars)"),{target:{value:"See current products."}});return result;}
describe("campaign center approval adapter",()=>{
 it("saves a pinned recipient as draft then opens approval, without legacy queue calls",async()=>{
  compose();fireEvent.click(screen.getByRole("button",{name:"Review push approval"}));await screen.findByTestId("push-review");
  expect(s.create).toHaveBeenCalledExactlyOnceWith({data:{campaign:{title:"Training update",body:"See current products.",url:"/store",category:"promos",audience:{type:"tokens",user_ids:[s.search.recipientId]},deep_link_target:{type:"store",id:null},scheduled_at:null},sendNow:false}});
  expect(s.dispatch).not.toHaveBeenCalled();
  expect(s.review.mock.calls[0][0]).toMatchObject({campaignId:"00000000-0000-4000-8000-000000000003",scheduledAt:null});
  expect((screen.getByPlaceholderText("User IDs (uuid), one per line or comma separated") as HTMLTextAreaElement).readOnly).toBe(true);
 });
 it("keeps a Malaysia-time schedule out of draft writes and binds it to review",async()=>{
  const {container}=compose();const input=container.querySelector('input[type="datetime-local"]')!;
  fireEvent.change(input,{target:{value:"2030-01-02T09:00"}});
  fireEvent.click(screen.getByRole("button",{name:"Review scheduled push"}));await screen.findByTestId("push-review");
  expect(s.create.mock.calls[0][0].data.campaign.scheduled_at).toBeNull();
  expect(s.review.mock.calls[0][0].scheduledAt).toBe("2030-01-02T01:00:00.000Z");
 });
 it("keeps a saved draft editable without claiming approval",async()=>{
  compose();fireEvent.click(screen.getByRole("button",{name:"Save as draft"}));await waitFor(()=>expect(s.create).toHaveBeenCalledTimes(1));
  expect(s.review).not.toHaveBeenCalled();expect(s.dispatch).not.toHaveBeenCalled();
 });
});
