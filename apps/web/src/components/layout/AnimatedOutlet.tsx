import { useState } from "react";
import { useLocation, useOutlet } from "react-router";
import { AnimatePresence, motion } from "motion/react";

/** Keeps the outgoing route rendered while it animates out. */
function FrozenOutlet() {
  const outlet = useOutlet();
  const [frozen] = useState(outlet);
  return frozen;
}

/**
 * Page transition: outgoing page blurs and lifts away, a scan line sweeps the
 * viewport, and the incoming page resolves out of blur. Paired with a warp in the 3D scene.
 */
export function AnimatedOutlet({ className, depth = 1 }: { className?: string; depth?: number }) {
  const location = useLocation();
  const key = location.pathname.split("/").slice(0, depth + 1).join("/") || "/";

  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={key}
        className={className}
        initial={{ opacity: 0, y: 26, scale: 0.985, filter: "blur(14px)" }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)", transition: { duration: 0.55, ease: [0.16, 1, 0.3, 1] } }}
        exit={{ opacity: 0, y: -18, scale: 1.01, filter: "blur(10px)", transition: { duration: 0.25, ease: "easeIn" } }}
      >
        <motion.div
          aria-hidden
          className="pointer-events-none fixed inset-x-0 z-40 h-px bg-gradient-to-r from-transparent via-neon-cyan to-transparent shadow-[0_0_24px_4px_var(--color-neon-cyan)]"
          initial={{ top: "0%", opacity: 1 }}
          animate={{ top: "100%", opacity: 0, transition: { duration: 0.7, ease: [0.65, 0, 0.35, 1] } }}
        />
        <FrozenOutlet />
      </motion.div>
    </AnimatePresence>
  );
}
