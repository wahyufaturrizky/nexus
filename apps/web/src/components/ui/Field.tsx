import { useCallback, useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { AnimatePresence, motion, useAnimate } from "motion/react";
import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/cn";
import { pulse, setFocus } from "@/fx/store";

type FieldProps = ComponentProps<"input"> & {
  label: string;
  error?: string;
  icon?: ReactNode;
  hint?: ReactNode;
};

/**
 * Floating-label input with a rotating energy border on focus, shake on error,
 * and focus state streamed into the 3D scene (it speeds up and brightens).
 */
export function Field({ label, error, icon, hint, className, type = "text", onFocus, onBlur, onChange, ref, ...props }: FieldProps) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const [filled, setFilled] = useState(Boolean(props.defaultValue || props.value));
  const [reveal, setReveal] = useState(false);
  const isPassword = type === "password";
  const floating = focused || filled;
  const [scope, animate] = useAnimate();
  const inner = useRef<HTMLInputElement | null>(null);

  // Forward the ref (react-hook-form's register() passes a callback ref) and keep our own.
  const setRef = useCallback(
    (el: HTMLInputElement | null) => {
      inner.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );

  // Values can be set without a change event (form reset, defaultValues, browser autofill).
  useEffect(() => {
    const sync = () => inner.current && setFilled(inner.current.value.length > 0);
    sync();
    const t = setTimeout(sync, 400);
    return () => clearTimeout(t);
  });

  // Shake whenever a new error message arrives (without remounting the input).
  useEffect(() => {
    if (error && scope.current) animate(scope.current, { x: [0, -7, 7, -5, 5, -2, 0] }, { duration: 0.42 });
  }, [error, animate, scope]);

  return (
    <div className={cn("space-y-1.5", className)}>
      <div
        ref={scope}
        className={cn(
          "energy-border glass rounded-xl transition-[box-shadow] duration-300",
          focused && "shadow-[0_0_30px_-12px_var(--color-neon-cyan)]",
        )}
        data-active={focused}
        data-invalid={Boolean(error)}
      >
        <div className="relative flex items-center">
          {icon && (
            <span className={cn("pl-3.5 transition-colors duration-300", focused ? "text-neon-cyan" : "text-mute")}>
              {icon}
            </span>
          )}
          <div className="relative flex-1">
            <motion.label
              htmlFor={id}
              className="pointer-events-none absolute left-3.5 origin-left text-mute"
              initial={false}
              animate={floating ? { y: -9, scale: 0.78, color: focused ? "#67e8f9" : "#8b93ad" } : { y: 0, scale: 1, color: "#8b93ad" }}
              transition={{ type: "spring", stiffness: 380, damping: 28 }}
              style={{ top: 15 }}
            >
              {label}
            </motion.label>
            <input
              id={id}
              ref={setRef}
              type={isPassword && reveal ? "text" : type}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? `${id}-err` : undefined}
              className="h-13 w-full rounded-xl bg-transparent px-3.5 pt-4 text-[15px] text-ink outline-none placeholder:text-transparent focus-visible:outline-none"
              onFocus={(e) => {
                setFocused(true);
                setFocus(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setFocused(false);
                setFocus(false);
                setFilled(e.target.value.length > 0);
                onBlur?.(e);
              }}
              onChange={(e) => {
                setFilled(e.target.value.length > 0);
                if (e.target.value.length % 4 === 0) pulse(0.08); // gentle "typing" energy
                onChange?.(e);
              }}
              {...props}
            />
          </div>
          {isPassword && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={reveal ? "Hide password" : "Show password"}
              onClick={() => setReveal((r) => !r)}
              className="mr-2 grid size-9 place-items-center rounded-lg text-mute transition hover:bg-white/5 hover:text-ink"
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={String(reveal)}
                  initial={{ rotate: -90, opacity: 0, scale: 0.6 }}
                  animate={{ rotate: 0, opacity: 1, scale: 1 }}
                  exit={{ rotate: 90, opacity: 0, scale: 0.6 }}
                  transition={{ duration: 0.18 }}
                >
                  {reveal ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </motion.span>
              </AnimatePresence>
            </button>
          )}
        </div>
      </div>
      <AnimatePresence initial={false}>
        {error ? (
          <motion.p
            id={`${id}-err`}
            role="alert"
            className="px-1 text-xs text-danger"
            initial={{ opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: "auto", y: 0 }}
            exit={{ opacity: 0, height: 0, y: -4 }}
          >
            {error}
          </motion.p>
        ) : hint ? (
          <motion.div className="px-1 text-xs text-mute" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {hint}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
