import { useState } from "react";
import { Link, useLocation } from "react-router";
import { useForm } from "react-hook-form";
import { useQuery } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, KeyRound, Loader2, User } from "lucide-react";
import { useAuth } from "@/app/auth";
import { api, toApiError } from "@/lib/api";
import { flash } from "@/fx/store";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { FormAlert } from "@/components/ui/FormAlert";
import { Stagger } from "@/components/ui/Stagger";

const schema = z.object({
  username: z.string().trim().min(1, "Username or email is required"),
  password: z.string().min(1, "Password is required"),
});
type Values = z.infer<typeof schema>;

export function LoginPage() {
  const { login, loginDemo } = useAuth();
  const location = useLocation();
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, formState } = useForm<Values>({ resolver: zodResolver(schema) });

  const [opening, setOpening] = useState<string | null>(null);
  const demo = useQuery({ queryKey: ["demo-accounts"], queryFn: api.demoAccounts, staleTime: Infinity });

  async function signIn(action: () => Promise<void>) {
    setError(null);
    try {
      await action();
      flash("success");
    } catch (e) {
      const err = toApiError(e);
      flash("error");
      setError(
        err.status === 429 ? "Too many attempts. Take a breath and try again in a minute." : err.message,
      );
    }
  }

  const onSubmit = handleSubmit(
    (v) => signIn(() => login(v.username, v.password)),
    () => flash("error", 700),
  );

  async function openDemo(username: string) {
    setOpening(username);
    await signIn(() => loginDemo(username));
    setOpening(null);
  }

  return (
    <Stagger>
      <Stagger.Item>
        <p className="mb-2 font-mono text-[11px] uppercase tracking-[0.25em] text-neon-cyan">Access terminal</p>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white">Welcome back</h1>
        <p className="mt-2 text-sm text-mute">Sign in to continue to your workspace.</p>
      </Stagger.Item>

      <form onSubmit={onSubmit} className="mt-8 space-y-4" noValidate>
        <Stagger.Item>
          <FormAlert message={error} />
        </Stagger.Item>
        <Stagger.Item>
          <Field label="Username or email" autoComplete="username" icon={<User className="size-4" />} error={formState.errors.username?.message} {...register("username")} />
        </Stagger.Item>
        <Stagger.Item>
          <Field label="Password" type="password" autoComplete="current-password" icon={<KeyRound className="size-4" />} error={formState.errors.password?.message} {...register("password")} />
        </Stagger.Item>
        <Stagger.Item className="pt-2">
          <Button type="submit" size="lg" className="w-full" loading={formState.isSubmitting}>
            Sign in <ArrowRight className="size-4 transition-transform group-hover:translate-x-1" />
          </Button>
        </Stagger.Item>
      </form>

      {!!demo.data?.length && (
        <section aria-labelledby="demo-title" className="mt-8 border-t border-line pt-6">
          <h2 id="demo-title" className="font-display text-base font-semibold text-white">Explore with a demo account</h2>
          <p className="mt-1 text-sm text-mute">No password needed. Sample data, view only.</p>
          <ul className="mt-4 space-y-2">
            {demo.data.map((a) => (
              <li key={a.username}>
                <button
                  type="button"
                  disabled={opening !== null || formState.isSubmitting}
                  onClick={() => openDemo(a.username)}
                  className="glass group flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left transition hover:border-neon-cyan/50 focus-visible:outline-2 focus-visible:outline-neon-cyan disabled:opacity-60"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-white">{a.fullName}</span>
                    <span className="block text-xs text-mute">{a.description}</span>
                  </span>
                  {opening === a.username
                    ? <Loader2 className="size-4 animate-spin text-neon-cyan" />
                    : <ArrowRight className="size-4 text-neon-cyan transition-transform group-hover:translate-x-1" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Stagger.Item>
        <p className="mt-8 text-center text-sm text-mute">
          New here?{" "}
          <Link to="/register" state={location.state} className="font-medium text-neon-cyan underline-offset-4 transition hover:text-white hover:underline">
            Create an account
          </Link>
        </p>
      </Stagger.Item>
    </Stagger>
  );
}
