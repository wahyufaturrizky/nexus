import { useEffect } from "react";
import { Navigate, useLocation } from "react-router";
import { motion } from "motion/react";
import { useAuth } from "@/app/auth";
import { setSceneMode } from "@/fx/store";
import { AnimatedOutlet } from "./AnimatedOutlet";
import { Footer } from "./Footer";
import { Logo } from "./Logo";

const HEADLINE = "Identity at light speed.";

export function AuthLayout() {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  useEffect(() => setSceneMode("auth"), []);
  if (isAuthenticated) {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== "/" ? from : "/dashboard"} replace />;
  }

  return (
    <div className="relative z-10 grid min-h-full lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">
            <AnimatedOutlet depth={1} />
          </div>
        </div>
        <p className="text-xs text-mute">Secured with rotating refresh tokens · RBAC · audit trail</p>
        <Footer className="mt-2" />
      </div>
      {/* Right column is mostly empty on purpose: the 3D core lives there. */}
      <div className="relative hidden items-end p-12 lg:flex">
        <h2 className="font-display text-5xl font-semibold leading-tight tracking-tight">
          {HEADLINE.split(" ").map((word, i) => (
            <motion.span
              key={i}
              className="mr-3 inline-block text-gradient"
              initial={{ opacity: 0, y: 30, rotateX: -80, filter: "blur(8px)" }}
              animate={{ opacity: 1, y: 0, rotateX: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.3 + i * 0.12, type: "spring", stiffness: 120, damping: 14 }}
            >
              {word}
            </motion.span>
          ))}
        </h2>
      </div>
    </div>
  );
}
