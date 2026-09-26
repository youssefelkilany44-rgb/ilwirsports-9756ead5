import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { usePrivateChatScroll } from "@/hooks/use-private-chat-scroll";

function setup(initialReadAt: string | null = null) {
  const mounted = renderHook(({version,read}) => usePrivateChatScroll(version,read,0), { initialProps: {version:1,read:initialReadAt} });
  const container = document.createElement("div");
  const message = document.createElement("div"); message.dataset.messageId="visible";
  container.append(message);
  Object.defineProperties(container,{scrollHeight:{value:1000,configurable:true},clientHeight:{value:400}});
  container.scrollTop=200;
  vi.spyOn(container,"getBoundingClientRect").mockReturnValue({top:100} as DOMRect);
  const position = vi.spyOn(message,"getBoundingClientRect").mockReturnValue({top:90,bottom:150} as DOMRect);
  const jump = vi.fn(); message.scrollIntoView=jump;
  mounted.result.current.scrollRef.current=container;
  mounted.result.current.firstUnreadAnchorRef.current=message;
  return {...mounted,container,position,jump};
}
describe("private history scroll interaction", () => {
  it("restores older history plus simultaneous append before a delayed marker without a later jump", () => {
    const h=setup();
    act(()=>{ h.result.current.beginHistoryNavigation(); h.result.current.preparePrepend(); });
    h.position.mockReturnValue({top:290,bottom:350} as DOMRect);
    Object.defineProperty(h.container,"scrollHeight",{value:1400});
    h.rerender({version:2,read:null});
    expect(h.container.scrollTop).toBe(400);
    h.container.scrollTop=350;
    act(()=>h.result.current.onScroll());
    h.rerender({version:2,read:"2026-09-26T10:00:00Z"});
    expect(h.container.scrollTop).toBe(350);
    expect(h.jump).not.toHaveBeenCalled();
    h.unmount();
  });
  it("does not force an off-bottom reader to a new incoming message", () => {
    const h=setup("");
    act(()=>h.result.current.onScroll());
    h.rerender({version:2,read:""});
    expect(h.container.scrollTop).toBe(200);
    expect(h.jump).not.toHaveBeenCalled();
    act(()=>h.result.current.onOwnMessage());
    h.rerender({version:3,read:""});
    expect(h.container.scrollTop).toBe(1000);
    h.unmount();
  });
});
