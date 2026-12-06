import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { failed: boolean };

/**
 * Catches rendering errors so one broken page shows a friendly message instead of a blank screen.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[MIZAKI] A page crashed:", error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;

    return (
      <div className="boot-screen" role="alert">
        <div className="brand-mark">M</div>
        <h1 className="crash-title">Something went wrong</h1>
        <p className="crash-text">This page hit an unexpected problem. Your data is safe.</p>
        <div className="crash-actions">
          <button className="btn btn-primary btn-lg" onClick={() => window.location.reload()}>
            Reload MIZAKI
          </button>
          <a className="crash-link" href="/">
            Go to Home
          </a>
        </div>
      </div>
    );
  }
}
