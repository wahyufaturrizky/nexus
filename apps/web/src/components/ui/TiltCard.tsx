import { useRef, type ComponentProps, type PointerEvent } from "react";
import { motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";
import { cn } from "@/lib/cn";

type TiltCardProps = ComponentProps<typeof motion.div> & { intensity?: number; spotlight?: boolean };

/** Glass card with 3D tilt towards the cursor and a spotlight that follows it. */
export function TiltCard({ className, children, intensity = 6, spotlight = true, ...props }: TiltCardProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rx = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const ry = useSpring(useMotionValue(0), { stiffness: 180, damping: 18 });
  const px = useMotionValue(-999);
  const py = useMotionValue(-999);
  const bg = useMotionTemplate`radial-gradient(420px circle at ${px}px ${py}px, rgb(34 211 238 / 0.10), transparent 45%)`;

  function move(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    ry.set(x * intensity);
    rx.set(-y * intensity);
    px.set(e.clientX - r.left);
    py.set(e.clientY - r.top);
  }
  function leave() {
    rx.set(0);
    ry.set(0);
    px.set(-999);
    py.set(-999);
  }

  return (
    <motion.div
      ref={ref}
      onPointerMove={move}
      onPointerLeave={leave}
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 1000 }}
      className={cn("glass relative overflow-hidden rounded-2xl", className)}
      {...props}
    >
      {spotlight && <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: bg }} />}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-neon-cyan/50 to-transparent" />
      <div className="relative">{children as React.ReactNode}</div>
    </motion.div>
  );
}
