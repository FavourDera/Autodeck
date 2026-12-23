import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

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
    return {
      hasError: true,
      message: error?.message || 'Something went wrong while rendering the workspace.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Graceful recovery UI handles display cleanly without noisy alerts
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center p-6 bg-[#061024] text-[#e8f0fe]">
          <div className="max-w-sm w-full studio-panel rounded-xl p-6 text-center space-y-4">
            <h1 className="text-[16px] font-semibold text-white">Workspace paused</h1>
            <p className="text-[12px] text-[#8ea5cc] leading-relaxed">{this.state.message}</p>
            <button
              type="button"
              onClick={this.handleReset}
              className="h-9 px-4 rounded-lg bg-[#2563eb] hover:bg-[#3b82f6] text-white text-[12px] font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore workspace</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
