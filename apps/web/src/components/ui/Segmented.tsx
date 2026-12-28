import { useId } from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/cn";
import { pulse } from "@/fx/store";

interface SegmentedProps<T extends string> {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string }[];
  className?: string;
}

/** Pill selector with a spring-animated shared indicator. */
export function Segmented<T extends string>({ value, onChange, options, className }: SegmentedProps<T>) {
  const id = useId();
  return (
    <div role="tablist" className={cn("glass inline-flex rounded-xl p-1", className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => {
              pulse(0.2);
              onChange(o.value);
            }}
            className={cn(
              "relative rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors",
              active ? "text-void" : "text-mute hover:text-ink",
            )}
          >
            {active && (
              <motion.span
                layoutId={`seg-${id}`}
                className="absolute inset-0 rounded-lg bg-gradient-to-r from-neon-cyan to-neon-violet shadow-[0_0_18px_-4px_var(--color-neon-cyan)]"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
              />
            )}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
