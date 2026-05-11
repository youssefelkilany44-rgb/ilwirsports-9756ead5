import { Component, type ErrorInfo, type ReactNode } from "react";
import { reportClientError } from "@/lib/error-reporter";

type Props = {
  source: string;
  fallback: (args: { error: Error; reset: () => void }) => ReactNode;
  children: ReactNode;
};

type State = { error: Error | null };

export class ReportingErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    void reportClientError({
      source: this.props.source,
      message: error.message || String(error),
      stack: error.stack ?? info.componentStack ?? null,
      context: { componentStack: info.componentStack ?? null },
    });
  }

  reset = () => this.setState({ error: null });

  render() {
    if (this.state.error) {
      return this.props.fallback({ error: this.state.error, reset: this.reset });
    }
    return this.props.children;
  }
}
