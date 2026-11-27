// @vitest-environment happy-dom
import React from "react";
import {cleanup,render,screen,fireEvent,waitFor} from "@testing-library/react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {OrderNotes} from "@/components/admin/OrderDetailNotes";
afterEach(cleanup);
describe("order note draft and retry",()=>{
 it("retains draft and exact operation on lost response; clears only after success",async()=>{
  const add=vi.fn().mockRejectedValueOnce(new Error("response lost")).mockResolvedValueOnce({});
  render(<OrderNotes notes={[]} onAdd={add} pending={false}/>);
  const input=screen.getByRole("textbox",{name:"Order note"}) as HTMLTextAreaElement;
  fireEvent.change(input,{target:{value:"internal note"}});
  fireEvent.click(screen.getByRole("button",{name:"Add internal note"}));
  await screen.findByRole("alert");expect(input.value).toBe("internal note");
  fireEvent.click(screen.getByRole("button",{name:"Add internal note"}));
  await waitFor(()=>expect(input.value).toBe(""));
  expect(add.mock.calls[0]).toEqual(add.mock.calls[1]);
 });
 it("customer-visible intent explicitly labelled and sent with false visibility",async()=>{
  const add=vi.fn().mockResolvedValue({});
  render(<OrderNotes notes={[]} onAdd={add} pending={false}/>);
  fireEvent.change(screen.getByRole("textbox",{name:"Order note"}),{target:{value:"shipping update"}});
  fireEvent.click(screen.getByRole("checkbox",{name:"Internal only"}));
  expect(screen.getByText("The order owner can read this note. No notification is sent.")).toBeTruthy();
  fireEvent.click(screen.getByRole("button",{name:"Add customer-visible note"}));
  await waitFor(()=>expect(add).toHaveBeenCalledWith("shipping update",false,expect.any(String)));
 });
});
