"use client";

import { useCallback, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";

interface ModalDrawerProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  closeOnEscape?: boolean;
  closeOnBackdropClick?: boolean;
  size?: "sm" | "md" | "lg" | "xl";
}

export default function ModalDrawer({
  open,
  onClose,
  title,
  children,
  closeOnEscape = true,
  closeOnBackdropClick = true,
  size = "md",
}: ModalDrawerProps) {
  const maxWidth = { sm: "max-w-md", md: "max-w-lg", lg: "max-w-3xl", xl: "max-w-5xl" }[size];
  const contentRef = useRef<HTMLDivElement>(null);
  const previousActive = useRef<HTMLElement | null>(null);

  const handleKeyDown = useCallback(
    (event: KeyboardEvent) => {
      if (closeOnEscape && event.key === "Escape") {
        onClose();
      }
    },
    [onClose, closeOnEscape],
  );

  useEffect(() => {
    if (open) {
      previousActive.current = document.activeElement as HTMLElement | null;
      document.addEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "hidden";
      const focusable = contentRef.current?.querySelector<HTMLElement>(
        "button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])",
      );
      focusable?.focus();
    } else {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
      previousActive.current?.focus();
    }
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [open, onClose, handleKeyDown, closeOnEscape]);

  return (
    <AnimatePresence>
      {open ? (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 backdrop-blur-sm bg-black/40"
            onClick={closeOnBackdropClick ? onClose : undefined}
            aria-hidden="true"
          />
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 300, damping: 30 }}
            className={`fixed top-1/2 left-1/2 z-60 -translate-x-1/2 -translate-y-1/2 w-full ${maxWidth} p-0 rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] shadow-[0_20px_60px_rgba(0,0,0,0.25)] outline-none`}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-title"
          >
            <div ref={contentRef} className="p-6">
              {title && (
                <div className="flex items-center justify-between mb-4">
                  <h2 id="modal-title" className="text-lg font-semibold text-text">
                    {title}
                  </h2>
                  <button
                    className="rounded-lg p-2 text-muted hover:text-text hover:bg-white/5 transition-colors"
                    onClick={onClose}
                    aria-label="Close"
                  >
                    <X size={20} strokeWidth={2} />
                  </button>
                </div>
              )}
              {children}
            </div>
          </motion.div>
        </>
      ) : null}
    </AnimatePresence>
  );
}
