import { Component, ErrorInfo, ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';
import { RpgPanel } from './RpgUi';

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
      message: error.message || 'An unexpected issue occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('DRAEVERSE ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let readable = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string; path?: string };
        if (parsed.error) {
          readable = `${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}`;
        }
      } catch {
        // Keep raw readable string
      }

      return (
        <div className="min-h-screen bg-[#F4FAF6] text-[#0E241C] flex items-center justify-center p-6">
          <RpgPanel variant="gold" className="max-w-md w-full p-8 text-center">
            <h1 className="text-xl font-bold text-[#0F3D2E] mb-2">
              Terjadi Kendala Sementara
            </h1>
            <p className="text-sm text-[#5F776D] mb-6 leading-relaxed break-words">
              {readable}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="rpg-btn-primary inline-flex items-center gap-2 px-5 py-2.5 text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang DRAEVERSE
            </button>
          </RpgPanel>
        </div>
      );
    }

    return this.props.children;
  }
}
