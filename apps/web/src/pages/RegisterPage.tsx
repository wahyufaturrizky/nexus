import { useState } from "react";
import { Link } from "react-router";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, AtSign, BadgeCheck, KeyRound, User } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api } from "@/lib/api";
import { applyServerErrors } from "@/lib/forms";
import { email, fullName, strongPassword, username } from "@/lib/validation";
import { flash } from "@/fx/store";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { PasswordMeter } from "@/components/ui/PasswordMeter";
import { Stagger } from "@/components/ui/Stagger";
import { useToast } from "@/components/ui/Toast";

const schema = z
  .object({ fullName, username, email, password: strongPassword, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords do not match" });
type Values = z.infer<typeof schema>;

export function RegisterPage() {
  const { login } = useAuth();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState, watch, setError: setFieldError } = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onTouched",
  });
  const password = watch("password") ?? "";

  const onSubmit = handleSubmit(
    async ({ confirm: _confirm, ...body }) => {
      setError(null);
      try {
        await api.register(body);
        toast.success("Account created", `Welcome aboard, ${body.fullName.split(" ")[0]}.`);
        await login(body.username, body.password);
      } catch (e) {
        flash("error");
        setError(applyServerErrors(e, setFieldError, ["fullName", "username", "email", "password"] as const));
      }
    },
    () => flash("error", 700),
  );

  return (
    <Stagger>
      <Stagger.Item>
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.25em] text-neon-violet">New identity</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white">Create your account</h1>
        <p className="mt-2 text-sm text-mute">It takes less than a minute.</p>
      </Stagger.Item>

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Stagger.Item>
          <FormAlert message={error} />
        </Stagger.Item>
        <Stagger.Item>
          <Field label="Full name" autoComplete="name" icon={<BadgeCheck className="size-4" />} error={formState.errors.fullName?.message} {...register("fullName")} />
        </Stagger.Item>
        <Stagger.Item className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" autoComplete="username" icon={<User className="size-4" />} error={formState.errors.username?.message} {...register("username")} />
          <Field label="Email" type="email" autoComplete="email" icon={<AtSign className="size-4" />} error={formState.errors.email?.message} {...register("email")} />
        </Stagger.Item>
        <Stagger.Item>
          <Field label="Password" type="password" autoComplete="new-password" icon={<KeyRound className="size-4" />} error={formState.errors.password?.message} {...register("password")} />
          <PasswordMeter value={password} />
        </Stagger.Item>
        <Stagger.Item>
          <Field label="Confirm password" type="password" autoComplete="new-password" icon={<KeyRound className="size-4" />} error={formState.errors.confirm?.message} {...register("confirm")} />
        </Stagger.Item>
        <Stagger.Item className="pt-2">
          <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
            Create account <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Button>
        </Stagger.Item>
      </form>

      <Stagger.Item>
        <p className="mt-8 text-center text-sm text-mute">
          Already have an account?{" "}
          <Link to="/login" className="font-medium text-neon-cyan underline-offset-4 transition hover:text-white hover:underline">
            Sign in
          </Link>
        </p>
      </Stagger.Item>
    </Stagger>
  );
}
