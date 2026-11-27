import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Something went wrong in this section.',
    };
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'Something unexpected happened while loading this corner.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error?.includes('Missing or insufficient permissions')) {
          friendly = 'Sign in with Google to view and update shared memories here.';
        }
      } catch {
        // non-JSON error
      }

      return (
        <div className="silver-glitter-card relative z-[2] mt-6 w-full max-w-4xl rounded-[1.75rem] bg-white/75 p-6 text-center backdrop-blur-md dark:bg-[#161126]/85">
          <p className="font-display text-2xl font-medium text-[#241b35] dark:text-[#f3ecfc]">
            Quiet pause
          </p>
          <p className="mt-1.5 text-xs text-[#4f4368] dark:text-[#c4b5d9]">{friendly}</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false, message: '' })}
            className="mt-4 cursor-pointer rounded-xl border border-[#94a3b8]/60 bg-white px-4 py-1.5 text-xs font-medium text-[#241b35] hover:bg-[#f8fafc] dark:border-[#cbd5e1]/35 dark:bg-[#231a3a] dark:text-[#f3ecfc]"
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
