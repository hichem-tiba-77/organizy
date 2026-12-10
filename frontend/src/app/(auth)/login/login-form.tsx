"use client";

import { Eye, EyeOff, LoaderCircle } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { AppMark } from "@/components/shell/app-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLogin } from "@/features/auth/api";
import { ApiError } from "@/lib/api";

/**
 * Only same-site paths are allowed as a post-login target (no open redirect).
 * Parsed like the browser would (it strips tabs/newlines, so "/	/evil.com" is
 * protocol-relative), then the origin must stay ours.
 */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/")) return "/";
  try {
    const base = "http://organizy.invalid";
    const url = new URL(next, base);
    return url.origin === base ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Wrong password. Try again.";
    if (error.status === 429)
      return "Too many attempts. Wait a minute, then try again.";
    if (error.status === 0)
      return "Can't reach the server. Is the backend running?";
  }
  return "Something went wrong. Try again.";
}

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const login = useLogin();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || login.isPending) return;
    login.mutate(password, { onSuccess: () => router.replace(next) });
  };

  return (
    <form
      onSubmit={submit}
      className="relative w-full max-w-sm rounded-[20px] bg-surface p-6 shadow-panel sm:p-8"
    >
      <AppMark className="mb-6 size-11" />
      <h1 className="text-title font-semibold tracking-tight">Welcome back</h1>
      <p className="mt-1 mb-6 text-meta text-muted-text">Log in to Organizy.</p>

      <label htmlFor="password" className="mb-2 block text-meta font-medium">
        Password
      </label>
      <div className="relative">
        <Input
          id="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={login.isError || undefined}
          aria-describedby={login.isError ? "login-error" : undefined}
          className="pr-12"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center rounded-r-lg text-muted-text hover:text-text focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </button>
      </div>
      {login.isError && (
        <p id="login-error" role="alert" className="mt-2 text-meta text-danger">
          {errorText(login.error)}
        </p>
      )}

      <Button
        type="submit"
        size="lg"
        className="mt-6 w-full"
        disabled={!password || login.isPending}
      >
        {login.isPending && (
          <LoaderCircle className="animate-spin" aria-hidden />
        )}
        Log in
      </Button>
    </form>
  );
}
