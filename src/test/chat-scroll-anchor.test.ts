import { describe, expect, it, vi } from "vitest";
import { captureChatScrollAnchor, restoreChatScrollAnchor } from "@/lib/chat-scroll-anchor";

const rect = (top: number, height: number) => ({ top, bottom:top+height, left:0, right:100, width:100, height, x:0, y:top, toJSON:()=>({}) });
function fixture() {
  const container = document.createElement("div");
  container.innerHTML = '<div data-message-id="older"></div><div data-message-id="visible"></div>';
  const [older, visible] = Array.from(container.children) as HTMLElement[];
  vi.spyOn(container,"getBoundingClientRect").mockReturnValue(rect(100,400));
  vi.spyOn(older,"getBoundingClientRect").mockReturnValue(rect(10,60));
  const position = vi.spyOn(visible,"getBoundingClientRect").mockReturnValue(rect(80,80));
  container.scrollTop = 300;
  return { container, visible, position };
}
describe("private history visible-message anchor", () => {
  it("preserves the partially visible message and ignores a concurrent append below it", () => {
    const {container,position} = fixture();
    const anchor = captureChatScrollAnchor(container)!;
    expect(anchor).toEqual({id:"visible",offset:-20});
    position.mockReturnValue(rect(280,80));
    const incoming = document.createElement("div"); incoming.dataset.messageId="incoming";
    container.append(incoming);
    Object.defineProperty(container,"scrollHeight",{value:1800});
    restoreChatScrollAnchor(container,anchor);
    expect(container.scrollTop).toBe(500);
  });
  it("does not invent an offset when the anchor disappears or history is empty", () => {
    const {container,visible} = fixture();
    const anchor = captureChatScrollAnchor(container)!;
    visible.remove(); restoreChatScrollAnchor(container,anchor);
    expect(container.scrollTop).toBe(300);
    expect(captureChatScrollAnchor(document.createElement("div"))).toBeNull();
  });
});
