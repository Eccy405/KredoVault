import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { ToastMessage } from '../types/database';

interface ToastBannerProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function ToastBanner({ toast, onDismiss }: ToastBannerProps) {
  if (!toast) return null;

  const isError = toast.variant === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed z-50 inset-x-3 sm:inset-x-auto sm:right-6 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-6 sm:max-w-md pointer-events-none"
    >
      <div
        className={`pointer-events-auto rounded-2xl px-4 py-3 shadow-2xl border backdrop-blur-md flex items-center gap-3 ${
          isError
            ? 'bg-[#1f1018]/95 border-rose-500/50 text-rose-200'
            : 'bg-[#161224]/95 border-purple-400/50 text-zinc-100'
        }`}
      >
        {isError ? (
          <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
        ) : (
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
        )}
        <p className="text-xs sm:text-sm font-medium leading-snug flex-1 min-w-0 break-words">
          {toast.text}
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar notificación"
          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
