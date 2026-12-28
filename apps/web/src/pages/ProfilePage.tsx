import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { KeyRound, LogOut, MonitorSmartphone, ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api, toApiError } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { strongPassword } from "@/lib/validation";
import { tokenStore } from "@/lib/tokens";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { PasswordMeter } from "@/components/ui/PasswordMeter";
import { Stagger } from "@/components/ui/Stagger";
import { TiltCard } from "@/components/ui/TiltCard";
import { useToast } from "@/components/ui/Toast";
import { ago, stamp } from "@/features/format";

const schema = z
  .object({ currentPassword: z.string().min(1, "Current password is required"), newPassword: strongPassword, confirm: z.string() })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match" })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ["newPassword"], message: "Choose a different password" });
type Values = z.infer<typeof schema>;

export function ProfilePage() {
  const { user, authorities, isDemo } = useAuth();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const [confirmAll, setConfirmAll] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const form = useForm<Values>({ resolver: zodResolver(schema), mode: "onTouched" });
  const pw = form.watch("newPassword") ?? "";

  const onSubmit = form.handleSubmit(async (v) => {
    setError(null);
    try {
      await api.changePassword(v.currentPassword, v.newPassword);
      toast.success("Password updated", "Use your new password next time you sign in.");
      form.reset();
    } catch (e) {
      const err = toApiError(e);
      setError(err.status === 400 && !Object.keys(err.fieldErrors).length ? err.message : applyServerErrors(e, form.setError, ["currentPassword", "newPassword"] as const));
    }
  });

  async function logoutEverywhere() {
    setSigningOut(true);
    try {
      await api.logoutAll();
      tokenStore.set(null);
    } catch (e) {
      toast.error("Could not sign out other sessions", toApiError(e).message);
      setSigningOut(false);
    }
  }

  const permissions = authorities.filter((a) => !a.startsWith("ROLE_") && a !== "DEMO");

  return (
    <>
      <PageHeader eyebrow="Self service" title="Profile & security" description="Your identity details, permissions and credentials." />
      <Stagger className="grid gap-4 lg:grid-cols-5">
        <Stagger.Item className="lg:col-span-2">
          <TiltCard className="p-6">
            <div className="flex items-center gap-4">
              <div className="relative grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-neon-cyan to-neon-violet font-display text-xl font-bold text-void shadow-[0_0_40px_-8px_var(--color-neon-cyan)]">
                {user?.fullName.split(/\s+/).map((s) => s[0]).slice(0, 2).join("").toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold text-white">{user?.fullName ?? <span className="skeleton inline-block h-5 w-32" />}</p>
                <p className="truncate text-sm text-mute">{user?.email}</p>
              </div>
            </div>
            <dl className="mt-6 space-y-3 text-sm">
              <div className="flex justify-between"><dt className="text-mute">Username</dt><dd>@{user?.username}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Status</dt><dd>{user && <Badge tone={user.status}>{user.status}</Badge>}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Last sign-in</dt><dd>{ago(user?.lastLoginAt)}</dd></div>
              <div className="flex justify-between"><dt className="text-mute">Created</dt><dd>{stamp(user?.createdAt)}</dd></div>
            </dl>
            <div className="mt-6 border-t border-line pt-5">
              <p className="mb-2 flex items-center gap-2 text-xs uppercase tracking-wider text-mute"><ShieldCheck className="size-3.5" /> Roles & permissions</p>
              <div className="flex flex-wrap gap-1.5">
                {user?.roles.map((r) => <Badge key={r}>{r}</Badge>)}
                {permissions.map((p) => <Badge key={p} tone="perm" className="font-mono normal-case">{p}</Badge>)}
              </div>
            </div>
          </TiltCard>
        </Stagger.Item>

        {!isDemo && <Stagger.Item className="space-y-4 lg:col-span-3">
          <TiltCard className="p-6" intensity={3}>
            <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white"><KeyRound className="size-5 text-neon-cyan" /> Change password</h2>
            <form onSubmit={onSubmit} className="mt-5 space-y-4" noValidate>
              <FormAlert message={error} />
              <Field label="Current password" type="password" autoComplete="current-password" error={form.formState.errors.currentPassword?.message} {...form.register("currentPassword")} />
              <div>
                <Field label="New password" type="password" autoComplete="new-password" error={form.formState.errors.newPassword?.message} {...form.register("newPassword")} />
                <PasswordMeter value={pw} />
              </div>
              <Field label="Confirm new password" type="password" autoComplete="new-password" error={form.formState.errors.confirm?.message} {...form.register("confirm")} />
              <div className="flex justify-end">
                <Button type="submit" loading={form.formState.isSubmitting}>Update password</Button>
              </div>
            </form>
          </TiltCard>

          <TiltCard className="p-6" intensity={3}>
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="flex items-center gap-2 font-display text-lg font-semibold text-white"><MonitorSmartphone className="size-5 text-neon-violet" /> Sessions</h2>
                <p className="mt-1 text-sm text-mute">Revoke every refresh token, signing you out on all devices, including this one.</p>
              </div>
              <Button variant="danger" onClick={() => setConfirmAll(true)}><LogOut className="size-4" /> Sign out everywhere</Button>
            </div>
          </TiltCard>
        </Stagger.Item>}
      </Stagger>

      <Dialog open={confirmAll} onClose={() => setConfirmAll(false)} title="Sign out everywhere?" description="All your active sessions will end immediately.">
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button>
          <Button variant="danger" loading={signingOut} onClick={logoutEverywhere}>Sign out all</Button>
        </div>
      </Dialog>
    </>
  );
}
