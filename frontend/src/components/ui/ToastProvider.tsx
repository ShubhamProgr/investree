"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle, AlertCircle, Info } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface Toast {
  id: string;
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
}

interface ToastContextValue {
  toast: (toast: Omit<Toast, "id">) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

interface ToastProviderProps {
  children: React.ReactNode;
}

const ICONS: Record<ToastType, React.ComponentType<{ size?: number; strokeWidth?: number }>> = {
  success: CheckCircle,
  error: AlertCircle,
  info: Info,
};

const COLORS: Record<ToastType, string> = {
  success: "text-emerald-400",
  error: "text-rose-400",
  info: "text-cyan-400",
};

const BG_COLORS: Record<ToastType, string> = {
  success: "rgba(16,185,129,0.08)",
  error: "rgba(244,63,94,0.08)",
  info: "rgba(6,182,212,0.08)",
};

const BORDER_COLORS: Record<ToastType, string> = {
  success: "rgba(16,185,129,0.4)",
  error: "rgba(244,63,94,0.4)",
  info: "rgba(6,182,212,0.4)",
};

export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<Toast[]>([]);

  const toast = useCallback((item: Omit<Toast, "id">) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((current) => [...current, { ...item, id, duration: item.duration ?? 4000 }]);
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const contextValue = useMemo(
    () => ({ toast, dismiss }),
    [toast, dismiss],
  );

  useEffect(() => {
    const timers: Array<ReturnType<typeof setTimeout>> = [];
    toasts.forEach((t) => {
      if (t.duration && t.duration > 0) {
        timers.push(setTimeout(() => dismiss(t.id), t.duration));
      }
    });
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [toasts, dismiss]);

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="fixed bottom-6 right-6 z-[100] flex flex-col gap-2 pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => {
            const ToastIcon = ICONS[t.type];
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 20, x: 20 }}
                animate={{ opacity: 1, y: 0, x: 0 }}
                exit={{ opacity: 0, y: 20, x: 20 }}
                transition={{ type: "spring", stiffness: 300, damping: 30 }}
                className="pointer-events-auto flex w-[360px] items-start gap-3 rounded-xl border p-4 shadow-[0_10px_40px_rgba(0,0,0,0.5)]"
                style={{
                  borderColor: BORDER_COLORS[t.type],
                  background: BG_COLORS[t.type],
                }}
              >
                <div className="flex shrink-0 items-center justify-center w-8 h-8 rounded-lg bg-white/5">
                  <ToastIcon size={16} strokeWidth={2.5} />
                </div>
                <div className="flex flex-col leading-none">
                  <h4 className={`text-sm font-semibold ${COLORS[t.type]}`}>{t.title}</h4>
                  {t.message && <p className="mt-1 text-xs text-muted">{t.message}</p>}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within a ToastProvider");
  return context;
}
