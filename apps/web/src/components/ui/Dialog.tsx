import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";
import { pulse } from "@/fx/store";
import { cn } from "@/lib/cn";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  className?: string;
}

export function Dialog({ open, onClose, title, description, children, className }: DialogProps) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    pulse(0.5);
    const prev = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const t = setTimeout(() => panel.current?.querySelector<HTMLElement>("input,select,button:not([data-close])")?.focus(), 60);
    return () => {
      window.removeEventListener("keydown", onKey);
      clearTimeout(t);
      prev?.focus?.();
    };
  }, [open, onClose]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center p-4" initial="hidden" animate="show" exit="hidden">
          <motion.div
            className="absolute inset-0 bg-void/70 backdrop-blur-sm"
            variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
            onClick={onClose}
          />
          <motion.div
            ref={panel}
            role="dialog"
            aria-modal="true"
            className={cn("glass relative w-full max-w-md rounded-2xl p-6 shadow-[0_0_80px_-20px_var(--color-neon-violet)]", className)}
            variants={{
              hidden: { opacity: 0, scale: 0.92, y: 24, rotateX: 12, filter: "blur(10px)" },
              show: { opacity: 1, scale: 1, y: 0, rotateX: 0, filter: "blur(0px)" },
            }}
            transition={{ type: "spring", stiffness: 300, damping: 26 }}
            style={{ transformPerspective: 900 }}
          >
            <div className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-neon-cyan to-transparent" />
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">{title}</h2>
                {description && <p className="mt-1 text-sm text-mute">{description}</p>}
              </div>
              <button
                data-close
                onClick={onClose}
                aria-label="Close"
                className="grid size-8 place-items-center rounded-lg text-mute transition hover:rotate-90 hover:bg-white/5 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
