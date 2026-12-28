import { useEffect, useState } from "react";
import { Navigate, NavLink, useLocation } from "react-router";
import { motion } from "motion/react";
import { LayoutDashboard, Users, ScrollText, UserCircle2, LogOut } from "lucide-react";
import { useAuth } from "@/app/auth";
import { setSceneMode } from "@/fx/store";
import type { Permission } from "@/lib/types";
import { cn } from "@/lib/cn";
import { AnimatedOutlet } from "./AnimatedOutlet";
import { Footer } from "./Footer";
import { Logo } from "./Logo";

const NAV: { to: string; label: string; icon: typeof Users; perm?: Permission }[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/users", label: "Users", icon: Users, perm: "USER_READ" },
  { to: "/audit", label: "Audit log", icon: ScrollText, perm: "AUDIT_READ" },
  { to: "/profile", label: "Profile", icon: UserCircle2 },
];

export function AppShell() {
  const { isAuthenticated, isDemo, can, user, username, logout } = useAuth();
  const location = useLocation();
  const [leaving, setLeaving] = useState(false);
  useEffect(() => setSceneMode("app"), []);

  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const items = NAV.filter((n) => !n.perm || can(n.perm));
  const initials = (user?.fullName ?? username ?? "?")
    .split(/\s+/)
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="relative z-10 flex min-h-full flex-col lg:flex-row">
      <motion.aside
        initial={{ x: -40, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 160, damping: 22 }}
        className="glass sticky top-0 z-30 flex shrink-0 items-center gap-2 border-x-0 border-t-0 px-4 py-3 lg:h-screen lg:w-64 lg:flex-col lg:items-stretch lg:border-y-0 lg:border-l-0 lg:border-r lg:px-4 lg:py-6"
      >
        <div className="lg:mb-8 lg:px-2">
          <Logo compact={false} />
        </div>
        <nav className="flex flex-1 gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {items.map((n, i) => (
            <motion.div key={n.to} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.06 }}>
              <NavLink
                to={n.to}
                className={({ isActive }) =>
                  cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors",
                    isActive ? "text-white" : "text-mute hover:text-ink",
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="nav-active"
                        className="absolute inset-0 rounded-xl bg-gradient-to-r from-neon-cyan/15 to-neon-violet/10 ring-1 ring-neon-cyan/30"
                        transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      >
                        <span className="absolute left-0 top-1/2 hidden h-5 w-0.5 -translate-y-1/2 rounded-full bg-neon-cyan shadow-[0_0_12px_var(--color-neon-cyan)] lg:block" />
                      </motion.span>
                    )}
                    <n.icon className="relative size-4 shrink-0 transition-transform duration-300 group-hover:scale-110 group-hover:text-neon-cyan" />
                    <span className="relative hidden whitespace-nowrap sm:inline">{n.label}</span>
                  </>
                )}
              </NavLink>
            </motion.div>
          ))}
        </nav>
        <div className="flex items-center gap-3 lg:mt-4 lg:rounded-xl lg:border lg:border-line lg:p-3">
          <div className="relative grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-neon-cyan to-neon-violet text-xs font-bold text-void">
            {initials}
            <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-void bg-neon-lime" />
          </div>
          <div className="hidden min-w-0 flex-1 lg:block">
            <p className="truncate text-sm font-medium text-white">{user?.fullName ?? username}</p>
            <p className="truncate text-xs text-mute">@{username}</p>
          </div>
          <motion.button
            whileHover={{ rotate: -12, scale: 1.1 }}
            whileTap={{ scale: 0.9 }}
            aria-label="Sign out"
            disabled={leaving}
            onClick={async () => {
              setLeaving(true);
              await logout();
            }}
            className="grid size-8 place-items-center rounded-lg text-mute transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <LogOut className="size-4" />
          </motion.button>
        </div>
      </motion.aside>
      <main className="flex min-w-0 flex-1 flex-col px-4 py-6 sm:px-8 lg:px-12 lg:py-10">
        {isDemo && (
          <p className="glass mx-auto mb-6 w-full max-w-6xl rounded-xl px-4 py-2.5 text-sm text-mute">
            <span className="font-medium text-neon-cyan">Demo account.</span> You see sample people only, and changes are turned off.
          </p>
        )}
        <AnimatedOutlet depth={1} className="mx-auto w-full max-w-6xl" />
        <Footer className="mx-auto mt-auto w-full max-w-6xl pt-10" />
      </main>
    </div>
  );
}

/** Route guard for permission-gated pages. */
export function RequirePermission({ perm, children }: { perm: Permission; children: React.ReactNode }) {
  const { can } = useAuth();
  return can(perm) ? children : <Navigate to="/dashboard" replace />;
}
