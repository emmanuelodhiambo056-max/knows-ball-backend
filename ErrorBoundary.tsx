import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI Error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0a1116] text-[#f1f5f2] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#131e26] border border-white/10 rounded-xl p-6 space-y-4">
            <h1 className="font-display text-3xl font-bold tracking-tight">Something went wrong</h1>
            <p className="text-sm text-slate-300 leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-emerald-500 text-[#07130e] font-semibold text-sm rounded-lg hover:bg-emerald-400 transition-colors"
            >
              Reload Knows Ball
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
