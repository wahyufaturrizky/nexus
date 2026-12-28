import { useEffect } from "react";
import { motion, useMotionValue, useSpring } from "motion/react";

/** Soft light that trails the cursor (mouse only, hidden on touch and reduced motion). */
export function CursorGlow() {
  const x = useMotionValue(-500);
  const y = useMotionValue(-500);
  const sx = useSpring(x, { stiffness: 120, damping: 20 });
  const sy = useSpring(y, { stiffness: 120, damping: 20 });

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x.set(e.clientX - 200);
      y.set(e.clientY - 200);
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [x, y]);

  return (
    <motion.div
      aria-hidden
      className="pointer-events-none fixed left-0 top-0 z-0 size-[400px] rounded-full opacity-60 mix-blend-screen motion-reduce:hidden [@media(pointer:coarse)]:hidden"
      style={{ x: sx, y: sy, background: "radial-gradient(circle, rgb(34 211 238 / 0.10), rgb(168 85 247 / 0.06) 40%, transparent 70%)" }}
    />
  );
}
