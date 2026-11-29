import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<{ children: ReactNode }, { hasError: boolean; message: string }> {
  state = { hasError: false, message: "" };

  static getDerivedStateFromError(error: unknown) {
    return { hasError: true, message: error instanceof Error ? error.message : String(error) };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-main" style={{ padding: "var(--s6)" }}>
          <div className="card" role="alert">
            <h1>Something went wrong</h1>
            <p className="muted" style={{ marginTop: "var(--s2)", fontSize: 13 }}>{this.state.message}</p>
            <button className="btn btn-ghost" style={{ marginTop: "var(--s3)" }} onClick={() => this.setState({ hasError: false, message: "" })}>Try again</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
