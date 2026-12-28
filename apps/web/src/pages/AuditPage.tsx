import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Globe, Radar, Search, Target } from "lucide-react";
import { api, toApiError } from "@/lib/api";
import { AUDIT_ACTIONS, type AuditAction } from "@/lib/types";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Select } from "@/components/ui/Select";
import { TiltCard } from "@/components/ui/TiltCard";
import { actionLabel, ago, stamp, toneFor } from "@/features/format";

const PAGE_SIZE = 20;

export function AuditPage() {
  const [actorInput, setActorInput] = useState("");
  const [actor, setActor] = useState("");
  const [action, setAction] = useState<AuditAction | "">("");
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<number | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setActor(actorInput.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [actorInput]);

  const params = { actor, action: action || undefined, page, size: PAGE_SIZE };
  const logs = useQuery({ queryKey: ["audit", "list", params], queryFn: () => api.auditLogs(params), placeholderData: keepPreviousData });
  const data = logs.data;

  return (
    <>
      <PageHeader eyebrow="Telemetry" title="Audit log" description="An immutable trail of every security-relevant event." />

      <div className="mb-5 grid gap-3 sm:grid-cols-[1fr_240px]">
        <Field label="Actor (exact username)" icon={<Search className="size-4" />} value={actorInput} onChange={(e) => setActorInput(e.target.value)} />
        <Select
          label="Action"
          value={action}
          onChange={(e) => {
            setAction(e.target.value as AuditAction | "");
            setPage(0);
          }}
        >
          <option value="">All actions</option>
          {AUDIT_ACTIONS.map((a) => <option key={a} value={a}>{actionLabel(a)}</option>)}
        </Select>
      </div>

      <TiltCard intensity={0} className="p-2 sm:p-4">
        {logs.isPending ? (
          <div className="space-y-2 p-2">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="skeleton h-12" />)}</div>
        ) : logs.isError ? (
          <p className="p-8 text-center text-sm text-danger">{toApiError(logs.error).message}</p>
        ) : data!.content.length === 0 ? (
          <div className="flex flex-col items-center gap-3 p-14 text-center text-sm text-mute">
            <motion.div animate={{ rotate: 360 }} transition={{ duration: 6, repeat: Infinity, ease: "linear" }}>
              <Radar className="size-8 text-neon-cyan/60" />
            </motion.div>
            Scanning… nothing matches these filters.
          </div>
        ) : (
          <ol className="relative">
            <AnimatePresence initial={false} mode="popLayout">
              {data!.content.map((log, i) => {
                const tone = toneFor(log.action);
                const expanded = open === log.id;
                return (
                  <motion.li
                    key={log.id}
                    layout
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0, transition: { delay: i * 0.025 } }}
                    exit={{ opacity: 0 }}
                    className="relative pl-7"
                  >
                    <span className="absolute bottom-0 left-[11px] top-0 w-px bg-line" />
                    <span className="absolute left-[6px] top-5 size-[11px] rounded-full ring-4 ring-[#0b0d16]" style={{ background: tone, boxShadow: `0 0 12px ${tone}` }} />
                    <button
                      onClick={() => setOpen(expanded ? null : log.id)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition-colors hover:bg-white/[0.04]"
                      aria-expanded={expanded}
                    >
                      <span className="rounded-md px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider" style={{ color: tone, background: `${tone}17` }}>
                        {actionLabel(log.action)}
                      </span>
                      <span className="truncate text-sm text-white">{log.actor}</span>
                      <span className="ml-auto shrink-0 text-xs text-mute" title={stamp(log.occurredAt)}>{ago(log.occurredAt)}</span>
                    </button>
                    <AnimatePresence initial={false}>
                      {expanded && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="overflow-hidden"
                        >
                          <dl className="mx-3 mb-3 grid gap-2 rounded-xl border border-line bg-black/20 p-4 font-mono text-xs sm:grid-cols-2">
                            <div className="flex gap-2"><Target className="size-3.5 text-mute" /><dt className="text-mute">target</dt><dd className="truncate text-ink">{log.targetType ?? "—"} {log.targetId ?? ""}</dd></div>
                            <div className="flex gap-2"><Globe className="size-3.5 text-mute" /><dt className="text-mute">ip</dt><dd className="text-ink">{log.ipAddress ?? "—"}</dd></div>
                            <div className="sm:col-span-2"><dt className="text-mute">time</dt><dd className="text-ink">{stamp(log.occurredAt)}</dd></div>
                            {log.details && <div className="sm:col-span-2"><dt className="text-mute">details</dt><dd className="whitespace-pre-wrap break-all text-ink">{log.details}</dd></div>}
                          </dl>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ol>
        )}

        {data && data.totalPages > 1 && (
          <div className="mt-2 flex items-center justify-between border-t border-line px-3 pt-3 text-xs text-mute">
            <span>{data.totalElements.toLocaleString()} events</span>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="size-4" /></Button>
              <span className="min-w-14 text-center font-mono">{page + 1} / {data.totalPages}</span>
              <Button size="icon" variant="ghost" aria-label="Next page" disabled={page + 1 >= data.totalPages} onClick={() => setPage((p) => p + 1)}><ChevronRight className="size-4" /></Button>
            </div>
          </div>
        )}
      </TiltCard>
    </>
  );
}
