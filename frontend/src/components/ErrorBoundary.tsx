import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = {
  children: ReactNode;
};

type State = {
  error?: Error;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = {};

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Keel page failed to render', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="page">
        <section className="emptyState" role="alert" aria-label="Page unavailable">
          <div className="emptyRule" aria-hidden="true" />
          <h3>This page could not be rendered</h3>
          <p>
            The on-chain reads returned a value the interface could not decode. The rest of the app
            is still available. Reload the page or switch deployments to recover.
          </p>
          <div className="emptyAction">
            <button
              type="button"
              className="buttonSecondary"
              onClick={() => window.location.reload()}
            >
              Reload page
            </button>
          </div>
        </section>
      </div>
    );
  }
}
