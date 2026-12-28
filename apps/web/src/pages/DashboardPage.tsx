import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "motion/react";
import { Activity, ArrowUpRight, ShieldAlert, ShieldCheck, UserCheck, Users } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api } from "@/lib/api";
import { PageHeader } from "@/components/layout/PageHeader";
import { TiltCard } from "@/components/ui/TiltCard";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Badge } from "@/components/ui/Badge";
import { Stagger } from "@/components/ui/Stagger";
import { actionLabel, ago, stamp, toneFor } from "@/features/format";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Stat({ label, value, icon: Icon, accent }: { label: string; value?: number; icon: typeof Users; accent: string }) {
  return (
    <TiltCard className="p-5" whileHover={{ y: -4 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}>
      <div className="flex items-start justify-between">
        <p className="text-xs uppercase tracking-wider text-mute">{label}</p>
        <span className="grid size-9 place-items-center rounded-lg" style={{ background: `${accent}1a`, color: accent, boxShadow: `0 0 24px -8px ${accent}` }}>
          <Icon className="size-4" />
        </span>
      </div>
      <p className="mt-4 font-display text-4xl font-semibold text-white">
        {value === undefined ? <span className="skeleton inline-block h-9 w-16 align-middle" /> : <AnimatedNumber value={value} />}
      </p>
    </TiltCard>
  );
}

export function DashboardPage() {
  const { user, username, can } = useAuth();
  const canUsers = can("USER_READ");
  const canAudit = can("AUDIT_READ");

  const total = useQuery({ queryKey: ["users", "count", "all"], queryFn: () => api.users({ size: 1 }), enabled: canUsers });
  const active = useQuery({ queryKey: ["users", "count", "ACTIVE"], queryFn: () => api.users({ status: "ACTIVE", size: 1 }), enabled: canUsers });
  const disabled = useQuery({ queryKey: ["users", "count", "DISABLED"], queryFn: () => api.users({ status: "DISABLED", size: 1 }), enabled: canUsers });
  const failures = useQuery({ queryKey: ["audit", "count", "LOGIN_FAILURE"], queryFn: () => api.auditLogs({ action: "LOGIN_FAILURE", size: 1 }), enabled: canAudit });
  const recent = useQuery({ queryKey: ["audit", "recent"], queryFn: () => api.auditLogs({ size: 8 }), enabled: canAudit });

  const firstName = (user?.fullName ?? username ?? "").split(" ")[0];

  return (
    <>
      <PageHeader
        eyebrow="Control center"
        title={
          <>
            {greeting()}, <span className="text-gradient">{firstName}</span>
          </>
        }
        description="Here is what is happening across your identity platform."
      />

      {canUsers || canAudit ? (
        <Stagger className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {canUsers && (
            <>
              <Stagger.Item><Stat label="Total users" value={total.data?.totalElements} icon={Users} accent="#22d3ee" /></Stagger.Item>
              <Stagger.Item><Stat label="Active" value={active.data?.totalElements} icon={UserCheck} accent="#a3e635" /></Stagger.Item>
              <Stagger.Item><Stat label="Disabled" value={disabled.data?.totalElements} icon={ShieldAlert} accent="#f472b6" /></Stagger.Item>
            </>
          )}
          {canAudit && (
            <Stagger.Item><Stat label="Failed logins" value={failures.data?.totalElements} icon={Activity} accent="#fb7185" /></Stagger.Item>
          )}
        </Stagger>
      ) : null}

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <TiltCard className="p-6 lg:col-span-2" intensity={4} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-mute">
            <ShieldCheck className="size-4 text-neon-cyan" /> Your identity
          </div>
          {user ? (
            <dl className="mt-5 space-y-3.5 text-sm">
              {[
                ["Name", user.fullName],
                ["Username", `@${user.username}`],
                ["Email", user.email],
                ["Last sign-in", ago(user.lastLoginAt)],
                ["Member since", stamp(user.createdAt)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-line pb-3 last:border-0">
                  <dt className="text-mute">{k}</dt>
                  <dd className="truncate text-right text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {user.roles.map((r) => <Badge key={r}>{r}</Badge>)}
              </div>
            </dl>
          ) : (
            <div className="mt-5 space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-5" />)}</div>
          )}
          <Link to="/profile" className="group mt-6 inline-flex items-center gap-1 text-sm text-neon-cyan hover:text-white">
            Manage profile <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
          </Link>
        </TiltCard>

        <TiltCard className="p-6 lg:col-span-3" intensity={3} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35 }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-mute">
              <Activity className="size-4 text-neon-violet" /> Live activity
              {canAudit && <span className="size-1.5 animate-pulse rounded-full bg-neon-lime shadow-[0_0_8px_var(--color-neon-lime)]" />}
            </div>
            {canAudit && (
              <Link to="/audit" className="text-xs text-mute transition hover:text-neon-cyan">View all</Link>
            )}
          </div>
          {!canAudit ? (
            <p className="mt-6 text-sm text-mute">Activity streams are visible to managers and administrators.</p>
          ) : recent.isPending ? (
            <div className="mt-5 space-y-3">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-9" />)}</div>
          ) : (
            <ol className="relative mt-5 space-y-1 before:absolute before:bottom-2 before:left-[7px] before:top-2 before:w-px before:bg-gradient-to-b before:from-neon-cyan/50 before:to-transparent">
              {recent.data?.content.map((log, i) => (
                <motion.li
                  key={log.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.4 + i * 0.05 }}
                  className="relative flex items-center gap-3 rounded-lg py-2 pl-6 pr-2 transition-colors hover:bg-white/[0.03]"
                >
                  <span className="absolute left-[3px] size-2.5 rounded-full ring-4 ring-void" style={{ background: toneFor(log.action), boxShadow: `0 0 10px ${toneFor(log.action)}` }} />
                  <span className="truncate text-sm">
                    <span className="font-medium text-white">{log.actor}</span> <span className="text-mute">{actionLabel(log.action)}</span>
                  </span>
                  <span className="ml-auto shrink-0 text-xs text-mute">{ago(log.occurredAt)}</span>
                </motion.li>
              ))}
              {recent.data?.content.length === 0 && <p className="pl-6 text-sm text-mute">No activity yet.</p>}
            </ol>
          )}
        </TiltCard>
      </div>
    </>
  );
}
