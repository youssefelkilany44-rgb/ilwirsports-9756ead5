import { Link, useRouterState } from "@tanstack/react-router";

/**
 * The same redirect, for gates that keep their own styling. Spread it onto a
 * `<Link to="/login">`: `<Link to="/login" search={useSignInSearch()}>`.
 */
export function useSignInSearch(): { redirect: string } {
  return { redirect: useRouterState({ select: (s) => s.location.href }) };
}

/**
 * "Sign in to register a team." — and then land back on Home.
 *
 * Six surfaces rendered a bare `<Link to="/login">` with no redirect: league
 * season registration, tournament registration, the team page, the league
 * console, creating a league, and the session join. Two of those are the paid
 * entry journeys.
 *
 * So a player taps Register on a tournament, is asked to sign in, signs in, and
 * arrives at the homepage. The tournament they were joining is gone from under
 * them and they have to find it again — after the moment of intent has passed.
 * `/login` already reads a `redirect` search param and already validates it as
 * a safe internal path; only two callers in the app were passing one.
 *
 * This carries the current href, so the destination is always exactly the
 * screen the visitor was refused, never a guess at which screen that was.
 */
export function SignInToContinue({
  message,
  action = "Sign in",
}: {
  /** What they were trying to do, in their words. "Sign in to register a team." */
  message: string;
  action?: string;
}) {
  // The full href — path plus any search the screen depends on. A tournament
  // registration that dropped its query string would return the visitor to a
  // different screen than the one they were on.
  const href = useRouterState({ select: (s) => s.location.href });

  return (
    <div className="grid min-h-screen place-items-center p-6 text-center">
      <div>
        <p className="mb-3 text-sm text-muted-foreground">{message}</p>
        <Link
          to="/login"
          search={{ redirect: href }}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {action}
        </Link>
      </div>
    </div>
  );
}
