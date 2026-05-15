import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportClientError } from "@/lib/error-reporter";

type FallbackArgs = {
  error: Error;
  reset: () => void;
  componentStack: string | null;
};

type Props = {
  source: string;
  fallback: (args: FallbackArgs) => ReactNode;
  children: ReactNode;
};

type State = { error: Error | null; componentStack: string | null };

export class ReportingErrorBoundary extends Component<Props, State> {
  state: State = { error: null, componentStack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const componentStack = info.componentStack ?? null;
    this.setState({ componentStack });
    void reportClientError({
      source: this.props.source,
      message: error.message || String(error),
      stack: error.stack ?? componentStack ?? null,
      context: { componentStack },
    });
  }

  reset = () => this.setState({ error: null, componentStack: null });

  render() {
    if (this.state.error) {
      return this.props.fallback({
        error: this.state.error,
        reset: this.reset,
        componentStack: this.state.componentStack,
      });
    }
    return this.props.children;
  }
}
