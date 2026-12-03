import { Component, type ReactNode } from "react";

export class ErrorBoundary extends Component<
  { children: ReactNode; message: string },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? (
      <main>
        <p role="alert">{this.props.message}</p>
      </main>
    ) : (
      this.props.children
    );
  }
}
