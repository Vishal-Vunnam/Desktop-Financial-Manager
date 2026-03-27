import React from 'react';

interface AppErrorBoundaryState {
  hasError: boolean;
  message: string | null;
}

export class AppErrorBoundary extends React.Component<
  React.PropsWithChildren,
  AppErrorBoundaryState
> {
  state: AppErrorBoundaryState = {
    hasError: false,
    message: null,
  };

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      message: error.message,
    };
  }

  componentDidCatch(error: Error) {
    console.error('Frontend render failure', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="shell shell--auth">
          <div className="orb orb-a" />
          <div className="orb orb-b" />
          <section className="auth-panel">
            <div className="eyebrow">Render Error</div>
            <h1>Frontend failed to load.</h1>
            <p className="auth-copy">
              The app hit a client-side error while rendering. Reload once. If it happens again,
              the message below is the failure point.
            </p>
            <div className="banner banner--error">
              {this.state.message ?? 'Unknown client-side error'}
            </div>
          </section>
        </main>
      );
    }

    return this.props.children;
  }
}
