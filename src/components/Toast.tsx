import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed right-5 top-20 z-50 flex w-full max-w-sm flex-col gap-2.5 px-4 sm:px-0"
      aria-live="polite"
      role="status"
    >
      {toasts.map((toast) => {
        const borderColor =
          toast.type === 'success'
            ? 'border-emerald-500/40'
            : toast.type === 'error'
              ? 'border-rose-500/40'
              : 'border-slate-700';

        const iconColor =
          toast.type === 'success'
            ? 'text-emerald-400'
            : toast.type === 'error'
              ? 'text-rose-400'
              : 'text-[#748FFF]';

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-xl border ${borderColor} bg-[#111827] px-4 py-3 text-sm text-[#F8FAFC] shadow-xl`}
          >
            {toast.type === 'success' ? (
              <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            ) : toast.type === 'error' ? (
              <AlertCircle className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            ) : (
              <Info className={`mt-0.5 h-4 w-4 shrink-0 ${iconColor}`} />
            )}
            <p className="flex-1 leading-snug text-slate-100">{toast.message}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Dismiss notification"
              className="rounded p-0.5 text-slate-400 transition-colors hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
