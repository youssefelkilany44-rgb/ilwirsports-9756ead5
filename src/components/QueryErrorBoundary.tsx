import { Component, type ReactNode } from "react";
import { QueryErrorResetBoundary } from "@tanstack/react-query";
import { reportClientError } from "@/lib/error-reporter";

type Props = { children: ReactNode; fallback?: (reset: () => void, error: Error) => ReactNode };
type State = { error: Error | null };

class InnerBoundary extends Component<
  { children: ReactNode; reset: () => void; fallback?: Props["fallback"] },
  State
> {
  state: State = { error: null };
  static getDerivedStateFromError(error: Error): State {
    return { error };
  }
  componentDidCatch(error: Error) {
    void reportClientError({
      source: "react-query-boundary",
      message: error?.message ?? String(error),
      stack: error?.stack ?? null,
    });
  }
  render() {
    if (this.state.error) {
      const reset = () => {
        this.props.reset();
        this.setState({ error: null });
      };
      if (this.props.fallback) return this.props.fallback(reset, this.state.error);
      return (
        <div className="mx-auto max-w-md p-8 text-center">
          <p className="text-sm text-mist">Something went wrong loading this view.</p>
          <button
            onClick={reset}
            className="mt-4 inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Non-blocking error boundary for React Query failures. Catches render-time
 * errors thrown by useSuspenseQuery / throwOnError queries and renders a
 * recoverable empty state instead of crashing entire tabs.
 */
export function QueryErrorBoundary({ children, fallback }: Props) {
  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <InnerBoundary reset={reset} fallback={fallback}>
          {children}
        </InnerBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}
