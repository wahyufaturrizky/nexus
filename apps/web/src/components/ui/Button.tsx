import { useRef, useState, type ComponentProps, type PointerEvent, type MouseEvent } from "react";
import { motion, useMotionValue, useSpring } from "motion/react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { pulse } from "@/fx/store";

const button = cva(
  "group relative inline-flex select-none items-center justify-center gap-2 overflow-hidden rounded-xl font-medium tracking-wide transition-[box-shadow,background-color,color,opacity] duration-300 disabled:pointer-events-none disabled:opacity-45",
  {
    variants: {
      variant: {
        primary:
          "bg-gradient-to-r from-neon-cyan via-sky-500 to-neon-violet text-void shadow-[0_0_24px_-6px_var(--color-neon-cyan)] hover:shadow-[0_0_38px_-4px_var(--color-neon-violet)]",
        outline:
          "glass text-ink hover:border-neon-cyan/50 hover:text-white hover:shadow-[0_0_24px_-10px_var(--color-neon-cyan)]",
        ghost: "text-mute hover:bg-white/5 hover:text-ink",
        danger:
          "bg-danger/15 text-danger ring-1 ring-danger/40 hover:bg-danger/25 hover:shadow-[0_0_28px_-8px_var(--color-danger)]",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4 text-sm",
        lg: "h-12 px-6 text-base",
        icon: "size-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Ripple = { id: number; x: number; y: number; size: number };

export type ButtonProps = Omit<
  ComponentProps<typeof motion.button>,
  "children" | "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"
> &
  VariantProps<typeof button> & {
    loading?: boolean;
    magnetic?: boolean;
    children?: React.ReactNode;
  };

/**
 * Magnetic hover, click ripple, sheen sweep, press spring, and an energy pulse into the 3D scene.
 */
export function Button({
  className,
  variant,
  size,
  loading,
  magnetic = true,
  disabled,
  children,
  onClick,
  onPointerMove,
  onPointerLeave,
  ...props
}: ButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ripples, setRipples] = useState<Ripple[]>([]);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 220, damping: 15, mass: 0.4 });
  const y = useSpring(my, { stiffness: 220, damping: 15, mass: 0.4 });

  function handleMove(e: PointerEvent<HTMLButtonElement>) {
    onPointerMove?.(e);
    if (!magnetic || e.pointerType !== "mouse" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    mx.set((e.clientX - r.left - r.width / 2) * 0.18);
    my.set((e.clientY - r.top - r.height / 2) * 0.3);
  }

  function handleLeave(e: PointerEvent<HTMLButtonElement>) {
    onPointerLeave?.(e);
    mx.set(0);
    my.set(0);
  }

  function handleClick(e: MouseEvent<HTMLButtonElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const sizePx = Math.max(r.width, r.height) * 2.2;
    const id = Date.now() + Math.random();
    // Keyboard clicks report 0,0: ripple from the centre instead.
    const cx = e.clientX ? e.clientX - r.left : r.width / 2;
    const cy = e.clientY ? e.clientY - r.top : r.height / 2;
    setRipples((rs) => [...rs, { id, x: cx - sizePx / 2, y: cy - sizePx / 2, size: sizePx }]);
    pulse(variant === "ghost" ? 0.25 : 0.6);
    onClick?.(e);
  }

  return (
    <motion.button
      ref={ref}
      style={{ x, y }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 400, damping: 20 }}
      className={cn(button({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={handleClick}
      {...props}
    >
      {/* sheen */}
      <span className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/40 to-transparent opacity-0 transition-none group-hover:left-[130%] group-hover:opacity-100 group-hover:transition-[left] group-hover:duration-700" />
      {ripples.map((r) => (
        <motion.span
          key={r.id}
          className="pointer-events-none absolute rounded-full bg-white/40"
          style={{ left: r.x, top: r.y, width: r.size, height: r.size }}
          initial={{ scale: 0, opacity: 0.6 }}
          animate={{ scale: 1, opacity: 0 }}
          transition={{ duration: 0.65, ease: "easeOut" }}
          onAnimationComplete={() => setRipples((rs) => rs.filter((x) => x.id !== r.id))}
        />
      ))}
      <span className="relative z-10 inline-flex items-center gap-2">
        {loading && <Loader2 className="size-4 animate-spin" />}
        {children}
      </span>
    </motion.button>
  );
}
