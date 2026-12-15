import {Component, type ErrorInfo, type ReactNode} from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected application error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ECHO ErrorBoundary caught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      let displayDetail = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage) as {error?: string; path?: string};
        if (parsed.error) {
          displayDetail = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Not JSON
      }

      return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#060d1f] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white dark:bg-[#0b162c] border border-slate-200 dark:border-[#1e3358] rounded-xl p-6 space-y-4 shadow-lg">
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">Something interrupted ECHO</h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">{displayDetail}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white dark:text-slate-950 bg-[#0f295c] dark:bg-sky-400 rounded-lg hover:bg-[#173b82] dark:hover:bg-sky-300 transition-colors"
            >
              Reload application
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
