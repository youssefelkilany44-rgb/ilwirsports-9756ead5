/**
 * Fullscreen and account-private chat surfaces have their own viewport,
 * scrolling transcript and composer. The global SEO footer (intended for
 * crawlable public content) must never paint over them. The membership
 * onboarding pill also cannot float above chat actions.
 */
export function isChatSurface(pathname: string): boolean {
  return /^\/chats(?:\/|$)/.test(pathname)
    || /^\/dm\/[^/]+\/?$/.test(pathname)
    || /^\/sessions\/[^/]+\/(?:chat|dm\/[^/]+)\/?$/.test(pathname)
    || /^\/clubs\/[^/]+\/(?:chat|room)\/?$/.test(pathname);
}
