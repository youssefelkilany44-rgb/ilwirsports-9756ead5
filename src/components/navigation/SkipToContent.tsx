import type { MouseEvent } from "react";

/** Native fragment fallback remains available before React hydrates. */
export function SkipToContent() {
  const skip = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    const document = event.currentTarget.ownerDocument;
    // Tab pages place their repeated TopBar inside the root main. Focus the
    // content after that header; standalone pages use the root landmark.
    const target =
      document.getElementById("app-shell-content") ?? document.getElementById("main-content");
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start", behavior: "instant" });
  };

  return (
    <a
      href="#main-content"
      onClick={skip}
      className="sr-only focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-[1000] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-lg focus:border focus:border-gold focus:bg-background focus:px-4 focus:py-2 focus:font-semibold focus:text-pearl focus:outline focus:outline-2 focus:outline-offset-2 focus:outline-gold"
    >
      Skip to content
    </a>
  );
}
