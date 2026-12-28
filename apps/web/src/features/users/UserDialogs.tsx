import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { motion } from "motion/react";
import { AtSign, BadgeCheck, Check, KeyRound, User as UserIcon } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api, toApiError } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { ROLES, type User, type UserStatus } from "@/lib/types";
import { email, fullName, strongPassword, username } from "@/lib/validation";
import { cn } from "@/lib/cn";
import { pulse } from "@/fx/store";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { PasswordMeter } from "@/components/ui/PasswordMeter";
import { Segmented } from "@/components/ui/Segmented";
import { useToast } from "@/components/ui/Toast";

function useInvalidateUsers() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["users"] });
}

/* ----------------------------------------------------------- Role picker */

function RolePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { hasRole } = useAuth();
  return (
    <div className="grid grid-cols-2 gap-2">
      {ROLES.map((r) => {
        const on = value.includes(r);
        const locked = r === "ADMIN" && !hasRole("ADMIN"); // backend rejects non-admins granting ADMIN
        return (
          <motion.button
            type="button"
            key={r}
            disabled={locked}
            whileTap={{ scale: 0.95 }}
            onClick={() => {
              pulse(0.25);
              onChange(on ? value.filter((x) => x !== r) : [...value, r]);
            }}
            className={cn(
              "relative flex items-center justify-between rounded-xl border px-3.5 py-3 text-left text-sm transition-all duration-300 disabled:cursor-not-allowed disabled:opacity-40",
              on
                ? "border-neon-cyan/60 bg-neon-cyan/10 text-white shadow-[0_0_24px_-10px_var(--color-neon-cyan)]"
                : "border-line text-mute hover:border-white/20 hover:text-ink",
            )}
          >
            <span className="font-medium tracking-wide">{r}</span>
            <motion.span
              className="grid size-5 place-items-center rounded-md border border-current"
              animate={{ scale: on ? 1 : 0.85, backgroundColor: on ? "rgb(34 211 238 / 1)" : "rgba(0,0,0,0)", color: on ? "#05060a" : "#8b93ad" }}
            >
              {on && <Check className="size-3.5" strokeWidth={3} />}
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );
}

/* ---------------------------------------------------------------- Create */

const createSchema = z.object({ fullName, username, email, password: strongPassword });
type CreateValues = z.infer<typeof createSchema>;

export function CreateUserDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateUsers();
  const [roles, setRoles] = useState<string[]>(["USER"]);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<CreateValues>({ resolver: zodResolver(createSchema), mode: "onTouched" });

  useEffect(() => {
    if (open) {
      form.reset();
      setRoles(["USER"]);
      setError(null);
    }
  }, [open, form]);

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      const u = await api.createUser({ ...v, roles });
      toast.success("User created", `@${u.username} is ready to sign in.`);
      invalidate();
      onClose();
    } catch (e) {
      setError(applyServerErrors(e, form.setError, ["fullName", "username", "email", "password"] as const));
    }
  });

  const pw = form.watch("password") ?? "";
  const errs = form.formState.errors;

  return (
    <Dialog open={open} onClose={onClose} title="New user" description="Provision an identity and choose its roles." className="max-w-lg">
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormAlert message={error} />
        <Field label="Full name" icon={<BadgeCheck className="size-4" />} error={errs.fullName?.message} {...form.register("fullName")} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" icon={<UserIcon className="size-4" />} error={errs.username?.message} {...form.register("username")} />
          <Field label="Email" type="email" icon={<AtSign className="size-4" />} error={errs.email?.message} {...form.register("email")} />
        </div>
        <div>
          <Field label="Temporary password" type="password" autoComplete="new-password" icon={<KeyRound className="size-4" />} error={errs.password?.message} {...form.register("password")} />
          <PasswordMeter value={pw} />
        </div>
        <div>
          <p className="mb-2 text-xs uppercase tracking-wider text-mute">Roles</p>
          <RolePicker value={roles} onChange={setRoles} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={form.formState.isSubmitting} disabled={roles.length === 0}>Create user</Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------------ Edit */

const editSchema = z.object({ fullName, email });
type EditValues = z.infer<typeof editSchema>;

export function EditUserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateUsers();
  const [status, setStatus] = useState<UserStatus>("ACTIVE");
  const [error, setError] = useState<string | null>(null);
  const form = useForm<EditValues>({ resolver: zodResolver(editSchema) });

  useEffect(() => {
    if (user) {
      form.reset({ fullName: user.fullName, email: user.email });
      setStatus(user.status);
      setError(null);
    }
  }, [user, form]);

  const onSubmit = form.handleSubmit(async (v) => {
    if (!user) return;
    setError(null);
    try {
      await api.updateUser(user.id, { ...v, status, version: user.version });
      toast.success("Changes saved", `@${user.username} was updated.`);
      invalidate();
      onClose();
    } catch (e) {
      const err = toApiError(e);
      if (err.status === 409) {
        invalidate();
        setError("Someone else changed this user while you were editing. Close and reopen to load the latest version.");
      } else {
        setError(applyServerErrors(e, form.setError, ["fullName", "email"] as const));
      }
    }
  });

  return (
    <Dialog open={Boolean(user)} onClose={onClose} title="Edit user" description={user ? `@${user.username}` : undefined}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <FormAlert message={error} />
        <Field label="Full name" icon={<BadgeCheck className="size-4" />} error={form.formState.errors.fullName?.message} {...form.register("fullName")} />
        <Field label="Email" type="email" icon={<AtSign className="size-4" />} error={form.formState.errors.email?.message} {...form.register("email")} />
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase tracking-wider text-mute">Status</span>
          <Segmented value={status} onChange={setStatus} options={[{ value: "ACTIVE", label: "Active" }, { value: "DISABLED", label: "Disabled" }]} />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={form.formState.isSubmitting}>Save changes</Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ----------------------------------------------------------------- Roles */

export function RolesDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateUsers();
  const [roles, setRoles] = useState<string[]>([]);
  useEffect(() => {
    if (user) setRoles(user.roles);
  }, [user]);

  const m = useMutation({
    mutationFn: () => api.assignRoles(user!.id, roles),
    onSuccess: (u) => {
      toast.success("Roles updated", `@${u.username}: ${u.roles.join(", ")}`);
      invalidate();
      onClose();
    },
    onError: (e) => toast.error("Could not update roles", toApiError(e).message),
  });

  return (
    <Dialog open={Boolean(user)} onClose={onClose} title="Assign roles" description={user ? `@${user.username}` : undefined}>
      <RolePicker value={roles} onChange={setRoles} />
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button loading={m.isPending} disabled={roles.length === 0} onClick={() => m.mutate()}>Apply roles</Button>
      </div>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- Delete */

export function DeleteUserDialog({ user, onClose }: { user: User | null; onClose: () => void }) {
  const toast = useToast();
  const invalidate = useInvalidateUsers();
  const [confirm, setConfirm] = useState("");
  useEffect(() => setConfirm(""), [user]);

  const m = useMutation({
    mutationFn: () => api.deleteUser(user!.id),
    onSuccess: () => {
      toast.success("User deleted", `@${user!.username} no longer has access.`);
      invalidate();
      onClose();
    },
    onError: (e) => toast.error("Delete failed", toApiError(e).message),
  });

  return (
    <Dialog open={Boolean(user)} onClose={onClose} title="Delete user" description="This revokes access immediately and cannot be undone." className="shadow-[0_0_80px_-20px_var(--color-danger)]">
      <p className="mb-3 text-sm text-mute">
        Type <span className="font-mono text-danger">{user?.username}</span> to confirm.
      </p>
      <Field label="Username" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="danger" loading={m.isPending} disabled={confirm !== user?.username} onClick={() => m.mutate()}>
          Delete forever
        </Button>
      </div>
    </Dialog>
  );
}
