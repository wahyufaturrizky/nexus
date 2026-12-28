import { cn } from "@/lib/cn";

const TONES: Record<string, string> = {
  ADMIN: "text-neon-pink ring-neon-pink/40 bg-neon-pink/10",
  MANAGER: "text-neon-violet ring-neon-violet/40 bg-neon-violet/10",
  HELPDESK: "text-amber-300 ring-amber-300/40 bg-amber-300/10",
  USER: "text-neon-cyan ring-neon-cyan/40 bg-neon-cyan/10",
  ACTIVE: "text-neon-lime ring-neon-lime/40 bg-neon-lime/10",
  DISABLED: "text-mute ring-white/15 bg-white/5",
  LOCKED: "text-danger ring-danger/40 bg-danger/10",
};

export function Badge({ children, tone, className }: { children: React.ReactNode; tone?: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ring-1",
        TONES[tone ?? String(children)] ?? "text-ink ring-white/15 bg-white/5",
        className,
      )}
    >
      {tone === "ACTIVE" && <span className="size-1.5 animate-pulse rounded-full bg-current" />}
      {children}
    </span>
  );
}
