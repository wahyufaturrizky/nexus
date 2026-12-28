import { useState, type ComponentProps } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";
import { setFocus } from "@/fx/store";

/** Native select (keeps full keyboard + mobile support) dressed in the energy-border style. */
export function Select({ label, className, children, onFocus, onBlur, ...props }: ComponentProps<"select"> & { label: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <label className={cn("energy-border glass relative block rounded-xl", className)} data-active={focused}>
      <span className="pointer-events-none absolute left-3.5 top-1.5 text-[10px] uppercase tracking-wider text-mute">{label}</span>
      <select
        className="h-13 w-full cursor-pointer appearance-none rounded-xl bg-transparent px-3.5 pt-4 text-sm text-ink outline-none [&>option]:bg-[#0e111c]"
        onFocus={(e) => {
          setFocused(true);
          setFocus(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          setFocus(false);
          onBlur?.(e);
        }}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className={cn("pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-mute transition-transform", focused && "rotate-180 text-neon-cyan")} />
    </label>
  );
}
