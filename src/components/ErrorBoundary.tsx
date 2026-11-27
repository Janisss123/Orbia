import { Component, type ReactNode } from 'react';

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('ORBIA crashed:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <div className="panel p-6">
          <p className="font-display text-2xl font-bold">The bowstring snapped.</p>
          <p className="mt-2 text-ink-soft">Something unexpected went wrong. Your progress is saved — reload to continue.</p>
          <button className="btn btn-gold mt-5 h-12 px-6" onClick={() => window.location.reload()}>
            Reload ORBIA
          </button>
        </div>
      </div>
    );
  }
}
