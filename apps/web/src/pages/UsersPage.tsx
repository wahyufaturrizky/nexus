import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, LockOpen, Pencil, Plus, Search, ShieldPlus, Trash2, UserX } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api, toApiError } from "@/lib/api";
import type { User, UserStatus } from "@/lib/types";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Segmented } from "@/components/ui/Segmented";
import { TiltCard } from "@/components/ui/TiltCard";
import { useToast } from "@/components/ui/Toast";
import { ago } from "@/features/format";
import { CreateUserDialog, DeleteUserDialog, EditUserDialog, RolesDialog } from "@/features/users/UserDialogs";

const PAGE_SIZE = 10;

function IconAction({ label, onClick, danger, children }: { label: string; onClick: () => void; danger?: boolean; children: React.ReactNode }) {
  return (
    <motion.button
      whileHover={{ scale: 1.15, y: -1 }}
      whileTap={{ scale: 0.9 }}
      title={label}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "grid size-8 place-items-center rounded-lg text-mute transition-colors",
        danger ? "hover:bg-danger/10 hover:text-danger" : "hover:bg-neon-cyan/10 hover:text-neon-cyan",
      )}
    >
      {children}
    </motion.button>
  );
}

export function UsersPage() {
  const { can, user: me } = useAuth();
  const toast = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [status, setStatus] = useState<"ALL" | UserStatus>("ALL");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [assigning, setAssigning] = useState<User | null>(null);
  const [deleting, setDeleting] = useState<User | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedQ(search.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const params = { q: debouncedQ, status: status === "ALL" ? undefined : status, page, size: PAGE_SIZE };
  const users = useQuery({ queryKey: ["users", "list", params], queryFn: () => api.users(params), placeholderData: keepPreviousData });

  const unlock = useMutation({
    mutationFn: (u: User) => api.unlockUser(u.id),
    onSuccess: (_, u) => {
      toast.success("Account unlocked", `@${u.username} can sign in again.`);
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e) => toast.error("Unlock failed", toApiError(e).message),
  });

  const data = users.data;
  const rows = data?.content ?? [];

  return (
    <>
      <PageHeader
        eyebrow="Directory"
        title="Users"
        description="Search, provision and govern every identity in the system."
        actions={can("USER_CREATE") && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4 transition-transform duration-300 group-hover:rotate-90" /> New user
          </Button>
        )}
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Field label="Search name, username or email" icon={<Search className="size-4" />} value={search} onChange={(e) => setSearch(e.target.value)} className="flex-1" />
        <Segmented
          value={status}
          onChange={(s) => {
            setStatus(s);
            setPage(0);
          }}
          options={[
            { value: "ALL", label: "All" },
            { value: "ACTIVE", label: "Active" },
            { value: "DISABLED", label: "Disabled" },
          ]}
        />
      </div>

      <TiltCard intensity={0} spotlight className="overflow-hidden">
        <div className="relative overflow-x-auto">
          {users.isFetching && (
            <motion.div
              className="absolute inset-x-0 top-0 z-10 h-0.5 bg-gradient-to-r from-transparent via-neon-cyan to-transparent"
              initial={{ x: "-100%" }}
              animate={{ x: "100%" }}
              transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }}
            />
          )}
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-line text-left text-[11px] uppercase tracking-wider text-mute">
                <th className="px-5 py-3.5 font-medium">User</th>
                <th className="px-5 py-3.5 font-medium">Roles</th>
                <th className="px-5 py-3.5 font-medium">Status</th>
                <th className="px-5 py-3.5 font-medium">Last sign-in</th>
                <th className="px-5 py-3.5" />
              </tr>
            </thead>
            <tbody>
              {users.isPending &&
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-line/60">
                    <td className="px-5 py-4" colSpan={5}><div className="skeleton h-8" /></td>
                  </tr>
                ))}
              <AnimatePresence mode="popLayout" initial={false}>
                {rows.map((u, i) => (
                  <motion.tr
                    key={u.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: i * 0.035 } }}
                    exit={{ opacity: 0, x: 40, filter: "blur(6px)" }}
                    className="group border-b border-line/60 transition-colors last:border-0 hover:bg-gradient-to-r hover:from-neon-cyan/[0.06] hover:to-transparent"
                  >
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-neon-cyan/30 to-neon-violet/30 text-xs font-semibold text-white ring-1 ring-white/10 transition-shadow group-hover:shadow-[0_0_16px_-2px_var(--color-neon-cyan)]">
                          {u.fullName.split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-white">
                            {u.fullName} {u.id === me?.id && <span className="text-xs text-neon-cyan">(you)</span>}
                          </p>
                          <p className="truncate text-xs text-mute">@{u.username} · {u.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex flex-wrap gap-1">{u.roles.map((r) => <Badge key={r}>{r}</Badge>)}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex gap-1">
                        <Badge tone={u.status}>{u.status}</Badge>
                        {u.locked && <Badge tone="LOCKED">Locked</Badge>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-mute">{ago(u.lastLoginAt)}</td>
                    <td className="px-5 py-3">
                      <div className="flex justify-end gap-0.5 opacity-60 transition-opacity group-hover:opacity-100">
                        {u.locked && can("USER_UPDATE") && (
                          <IconAction label="Unlock" onClick={() => unlock.mutate(u)}><LockOpen className="size-4" /></IconAction>
                        )}
                        {can("USER_UPDATE") && (
                          <IconAction label="Edit" onClick={() => setEditing(u)}><Pencil className="size-4" /></IconAction>
                        )}
                        {can("USER_ROLE_ASSIGN") && (
                          <IconAction label="Roles" onClick={() => setAssigning(u)}><ShieldPlus className="size-4" /></IconAction>
                        )}
                        {can("USER_DELETE") && u.id !== me?.id && (
                          <IconAction label="Delete" danger onClick={() => setDeleting(u)}><Trash2 className="size-4" /></IconAction>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>

          {users.isError && <p className="p-8 text-center text-sm text-danger">{toApiError(users.error).message}</p>}
          {!users.isPending && !users.isError && rows.length === 0 && (
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-3 p-14 text-center">
              <motion.div animate={{ y: [0, -6, 0] }} transition={{ duration: 3, repeat: Infinity }} className="grid size-14 place-items-center rounded-2xl bg-white/5 text-mute">
                <UserX className="size-6" />
              </motion.div>
              <p className="text-sm text-mute">No users match this signal.</p>
            </motion.div>
          )}
        </div>

        {data && data.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-xs text-mute">
            <span>
              {data.page * data.size + 1}–{Math.min((data.page + 1) * data.size, data.totalElements)} of {data.totalElements}
            </span>
            <div className="flex items-center gap-1">
              <Button size="icon" variant="ghost" aria-label="Previous page" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                <ChevronLeft className="size-4" />
              </Button>
              <span className="min-w-14 text-center font-mono">{page + 1} / {data.totalPages}</span>
              <Button size="icon" variant="ghost" aria-label="Next page" disabled={page + 1 >= data.totalPages} onClick={() => setPage((p) => p + 1)}>
                <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </TiltCard>

      <CreateUserDialog open={creating} onClose={() => setCreating(false)} />
      <EditUserDialog user={editing} onClose={() => setEditing(null)} />
      <RolesDialog user={assigning} onClose={() => setAssigning(null)} />
      <DeleteUserDialog user={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
