import { useCallback, useLayoutEffect, useRef } from "react";
import { captureChatScrollAnchor, restoreChatScrollAnchor, type ChatScrollAnchor } from "@/lib/chat-scroll-anchor";

export function usePrivateChatScroll(messages: unknown, initialReadAt: string | null, firstUnreadIdx: number) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const firstUnreadAnchorRef = useRef<HTMLDivElement>(null);
  const initialPositioned = useRef(false);
  const prepend = useRef<ChatScrollAnchor | null>(null);
  const pinned = useRef(true);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    if (prepend.current) {
      const anchor = prepend.current;
      prepend.current = null;
      restoreChatScrollAnchor(element, anchor);
      return;
    }
    if (initialReadAt === null) return;
    if (!initialPositioned.current) {
      initialPositioned.current = true;
      if (firstUnreadIdx >= 0 && firstUnreadAnchorRef.current) {
        firstUnreadAnchorRef.current.scrollIntoView({ block: "center" });
        return;
      }
    }
    if (pinned.current) element.scrollTop = element.scrollHeight;
  }, [messages, initialReadAt, firstUnreadIdx]);

  const onScroll = useCallback(() => {
    const element = scrollRef.current;
    if (!element) return;
    initialPositioned.current = true;
    pinned.current = element.scrollHeight - element.scrollTop - element.clientHeight < 80;
  }, []);
  const beginHistoryNavigation = useCallback(() => {
    // Deliberate navigation supersedes an initial unread marker still in flight.
    initialPositioned.current = true;
    pinned.current = false;
  }, []);
  const preparePrepend = useCallback(() => {
    if (scrollRef.current) prepend.current = captureChatScrollAnchor(scrollRef.current);
  }, []);
  const onOwnMessage = useCallback(() => { pinned.current = true; }, []);
  return { scrollRef, firstUnreadAnchorRef, onScroll, beginHistoryNavigation, preparePrepend, onOwnMessage };
}
