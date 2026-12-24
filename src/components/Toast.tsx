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
      <div className="fixed top-[62px] md:top-[68px] left-1/2 -translate-x-1/2 z-[110] flex flex-col items-center gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
        {items.map((item) => (
          <div
            key={item.id}
            className="liquid-glass-dark pointer-events-auto flex items-center gap-2.5 px-4 py-2.5 rounded-full text-white fx-enter"
            role="status"
          >
            {item.kind === 'success' && <CheckCircle2 className="w-4 h-4 text-[#34C759] shrink-0" />}
            {item.kind === 'error' && <XCircle className="w-4 h-4 text-[#FF453A] shrink-0" />}
            {item.kind === 'info' && <Info className="w-4 h-4 text-[#4CE39F] shrink-0" />}
            <span className="text-[13px] font-medium leading-snug">{item.message}</span>
            <button
              onClick={() => setItems((prev) => prev.filter((t) => t.id !== item.id))}
              className="text-white/55 hover:text-white cursor-pointer ml-1"
              aria-label="Tutup notifikasi"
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
