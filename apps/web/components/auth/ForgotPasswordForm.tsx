"use client";

import { useState, useTransition } from "react";
import { resetPassword } from "@/lib/firebase-auth";

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const fd = new FormData();
    fd.append("email", email);

    startTransition(async () => {
      const result = await resetPassword(fd);
      if (result?.error) setError(result.error);
      else setSent(true);
    });
  }

  if (sent) {
    return (
      <div className="text-center">
        <div className="w-12 h-12 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M4 10l4 4 8-8" stroke="#27AE60" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <p className="text-base font-medium text-ink">Check your email</p>
        <p className="mt-1 text-sm text-muted">
          We sent a reset link to <strong>{email}</strong>
        </p>
        <a href="/login" className="mt-6 inline-block text-sm text-accent hover:text-accent-dark transition-colors">
          Back to sign in
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-ink" htmlFor="email">
          Email address
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoComplete="email"
          className="w-full rounded-lg border border-border px-3.5 py-2.5 text-base text-ink bg-paper placeholder:text-muted/60 outline-none focus:ring-2 focus:ring-accent focus:border-accent transition-colors"
        />
      </div>

      {error && (
        <p className="text-sm text-error bg-error/8 border border-error/20 rounded-lg px-3.5 py-2.5">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 bg-accent text-paper rounded-lg font-medium hover:bg-accent-dark transition-colors disabled:opacity-50"
      >
        {isPending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}
