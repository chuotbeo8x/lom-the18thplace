import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { vi } from '../../locales/vi';
import { reportError } from '../../services/errorReporting';
import { isStaleBuildError } from '../../services/appUpdate';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** `view`: one screen inside the shell (navigation stays usable). `app`: whole page. */
  scope: 'view' | 'app';
  /** When this value changes (e.g. the user switches tab), a crashed view is retried. */
  resetKey?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Contains a render crash to the smallest useful area instead of unmounting the
 * whole React tree (which leaves staff with a blank white page).
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    // An old tab after a deploy: expected, fixed by reloading, not a bug to report.
    if (isStaleBuildError(error)) return;
    if (import.meta.env.DEV) {
      console.error(`[LOM] ${this.props.scope} crashed`, error, info.componentStack);
    }
    reportError(error, { boundary: this.props.scope });
  }

  componentDidUpdate(previous: ErrorBoundaryProps) {
    if (this.state.error && previous.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  private retry = () => this.setState({ error: null });

  private reload = () => window.location.reload();

  render() {
    if (!this.state.error) return this.props.children;

    const isApp = this.props.scope === 'app';
    // Retrying cannot help an old tab: the missing file only comes back with a reload.
    const needsUpdate = isStaleBuildError(this.state.error);
    const title = needsUpdate ? vi.errors.updateTitle : isApp ? vi.errors.appTitle : vi.errors.viewTitle;
    const body = needsUpdate ? vi.errors.updateBody : isApp ? vi.errors.appBody : vi.errors.viewBody;
    return (
      <div
        role="alert"
        className={isApp
          ? 'min-h-dvh grid place-items-center bg-slate-50 p-6 text-center'
          : 'grid place-items-center px-4 py-12 text-center'}
      >
        <div className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <AlertTriangle aria-hidden="true" className="mx-auto h-8 w-8 text-amber-700" />
          <h1 className="mt-3 text-lg font-bold text-slate-900">
            {title}
          </h1>
          <p className="mt-2 text-sm text-slate-500">{body}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {!isApp && !needsUpdate && (
              <button
                type="button"
                onClick={this.retry}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {vi.errors.retry}
              </button>
            )}
            <button
              type="button"
              onClick={this.reload}
              className={needsUpdate
                ? 'min-h-11 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700'
                : 'min-h-11 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50'}
            >
              {vi.errors.reload}
            </button>
          </div>
        </div>
      </div>
    );
  }
}
