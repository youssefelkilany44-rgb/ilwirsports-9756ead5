# Navigation: Back affordance contract

All sub-route pages MUST use `<BackButton fallbackTo="...">` from `src/components/navigation/BackButton.tsx`.
The fallback is the **tab root** (`/chats`, `/profile`, `/sessions`, `/clubs`, `/compete`, `/settings`), never a sibling tab.
When navigating from a tab list to a detail page, plant the referrer with `<Link state={{ from: location.pathname }}>` or `plantBackReferrer(currentPath)` so the back arrow returns to the correct tab.
Never hardcode a tab route in a back link.
