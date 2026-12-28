import { motion } from "motion/react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { passwordRules } from "@/lib/validation";

const COLORS = ["#fb7185", "#fb7185", "#f97316", "#facc15", "#22d3ee", "#a3e635"];

export function PasswordMeter({ value }: { value: string }) {
  const passed = passwordRules.filter((r) => r.test(value)).length;
  return (
    <div className="space-y-2.5 pt-1">
      <div className="flex gap-1.5">
        {passwordRules.map((r, i) => (
          <div key={r.id} className="h-1 flex-1 overflow-hidden rounded-full bg-white/8">
            <motion.div
              className="h-full rounded-full"
              initial={false}
              animate={{ width: i < passed ? "100%" : "0%", backgroundColor: COLORS[passed] }}
              transition={{ type: "spring", stiffness: 260, damping: 26, delay: i * 0.03 }}
              style={{ boxShadow: i < passed ? `0 0 10px ${COLORS[passed]}` : undefined }}
            />
          </div>
        ))}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
        {passwordRules.map((r) => {
          const ok = r.test(value);
          return (
            <li key={r.id} className={cn("flex items-center gap-1.5 transition-colors duration-300", ok ? "text-neon-lime" : "text-mute")}>
              <motion.span
                className="grid size-3.5 place-items-center rounded-full border border-current"
                animate={{ scale: ok ? [1, 1.35, 1] : 1, backgroundColor: ok ? "rgb(163 230 53 / 0.2)" : "rgba(0,0,0,0)" }}
                transition={{ duration: 0.3 }}
              >
                {ok && <Check className="size-2.5" strokeWidth={3} />}
              </motion.span>
              {r.label}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
