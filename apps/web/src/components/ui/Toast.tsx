import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";
import { flash } from "@/fx/store";
import { cn } from "@/lib/cn";

type Kind = "success" | "error" | "info";
interface ToastItem {
  id: number;
  kind: Kind;
  title: string;
  description?: string;
}

const ToastCtx = createContext<((t: Omit<ToastItem, "id">) => void) | null>(null);

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };
const TONES = {
  success: "text-neon-lime shadow-[0_0_40px_-16px_var(--color-neon-lime)]",
  error: "text-danger shadow-[0_0_40px_-16px_var(--color-danger)]",
  info: "text-neon-cyan shadow-[0_0_40px_-16px_var(--color-neon-cyan)]",
};
const DURATION = 4200;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const push = useCallback(
    (t: Omit<ToastItem, "id">) => {
      const id = Date.now() + Math.random();
      setItems((xs) => [...xs.slice(-3), { ...t, id }]);
      if (t.kind !== "info") flash(t.kind); // tint the 3D scene
      setTimeout(() => dismiss(id), DURATION);
    },
    [dismiss],
  );

  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2" aria-live="polite">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const Icon = ICONS[t.kind];
            return (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, x: 80, scale: 0.9, filter: "blur(8px)" }}
                animate={{ opacity: 1, x: 0, scale: 1, filter: "blur(0px)" }}
                exit={{ opacity: 0, x: 80, scale: 0.9, transition: { duration: 0.2 } }}
                transition={{ type: "spring", stiffness: 350, damping: 28 }}
                className={cn("glass pointer-events-auto relative overflow-hidden rounded-xl p-3.5 pr-10", TONES[t.kind])}
              >
                <div className="flex gap-3">
                  <Icon className="mt-0.5 size-5 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white">{t.title}</p>
                    {t.description && <p className="mt-0.5 text-xs text-mute">{t.description}</p>}
                  </div>
                </div>
                <button
                  onClick={() => dismiss(t.id)}
                  aria-label="Dismiss"
                  className="absolute right-2 top-2 grid size-6 place-items-center rounded-md text-mute hover:bg-white/5 hover:text-ink"
                >
                  <X className="size-3.5" />
                </button>
                <motion.div
                  className="absolute bottom-0 left-0 h-0.5 bg-current"
                  initial={{ width: "100%" }}
                  animate={{ width: "0%" }}
                  transition={{ duration: DURATION / 1000, ease: "linear" }}
                />
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const push = useContext(ToastCtx);
  if (!push) throw new Error("useToast must be used inside <ToastProvider>");
  return useMemo(
    () => ({
      success: (title: string, description?: string) => push({ kind: "success", title, description }),
      error: (title: string, description?: string) => push({ kind: "error", title, description }),
      info: (title: string, description?: string) => push({ kind: "info", title, description }),
    }),
    [push],
  );
}
