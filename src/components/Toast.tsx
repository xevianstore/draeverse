import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({ showToast: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const showToast = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setItems((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div className="fixed bottom-20 md:bottom-6 right-4 z-[80] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
        {items.map((item) => (
          <div
            key={item.id}
            className="pointer-events-auto flex items-start gap-3 px-4 py-3 rounded-xl border bg-[#0B1B15]/95 text-[#F2F7F5] shadow-[0_10px_28px_rgba(0,0,0,0.55)] border-[#D8B66E]/45 backdrop-blur-md"
            role="status"
          >
            {item.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-[#67E8B8] shrink-0 mt-0.5" />}
            {item.kind === 'error' && <XCircle className="w-4 h-4 text-[#E5484D] shrink-0 mt-0.5" />}
            {item.kind === 'info' && <Info className="w-4 h-4 text-[#D8B66E] shrink-0 mt-0.5" />}
            <span className="text-sm flex-1 leading-snug">{item.message}</span>
            <button
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
              className="text-[#98AFA7] hover:text-[#F2F7F5] cursor-pointer"
              aria-label="Dismiss notification"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
