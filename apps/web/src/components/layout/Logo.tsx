import { Link } from "react-router";
import { motion } from "motion/react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className="group inline-flex items-center gap-2.5">
      <motion.svg
        viewBox="0 0 32 32"
        className="size-8 drop-shadow-[0_0_10px_var(--color-neon-cyan)]"
        whileHover={{ rotate: 180 }}
        transition={{ type: "spring", stiffness: 120, damping: 12 }}
      >
        <defs>
          <linearGradient id="logo-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22d3ee" />
            <stop offset="1" stopColor="#a855f7" />
          </linearGradient>
        </defs>
        <motion.path
          d="M16 2 29 9.5v13L16 30 3 22.5v-13z"
          fill="none"
          stroke="url(#logo-g)"
          strokeWidth="2.5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 1.4, ease: "easeInOut" }}
        />
        <motion.circle cx="16" cy="16" r="4" fill="url(#logo-g)" animate={{ r: [4, 5, 4] }} transition={{ duration: 2.4, repeat: Infinity }} />
      </motion.svg>
      {!compact && (
        <span className="font-display text-lg font-semibold tracking-tight text-white">
          Nexus<span className="text-neon-cyan">.</span>
        </span>
      )}
    </Link>
  );
}
