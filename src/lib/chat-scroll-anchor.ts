export type ChatScrollAnchor = { id: string; offset: number };

export function captureChatScrollAnchor(container: HTMLElement): ChatScrollAnchor | null {
  const top = container.getBoundingClientRect().top;
  for (const message of container.querySelectorAll<HTMLElement>("[data-message-id]")) {
    const rect = message.getBoundingClientRect();
    if (rect.bottom > top) return { id: message.dataset.messageId!, offset: rect.top - top };
  }
  return null;
}

export function restoreChatScrollAnchor(container: HTMLElement, anchor: ChatScrollAnchor): void {
  const message = Array.from(container.querySelectorAll<HTMLElement>("[data-message-id]"))
    .find((element) => element.dataset.messageId === anchor.id);
  if (!message) return;
  // Content appended below the anchor must not count as prepended height.
  container.scrollTop += message.getBoundingClientRect().top - container.getBoundingClientRect().top - anchor.offset;
}
