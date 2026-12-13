"use client";

import { useState, useTransition } from "react";
import { authClient } from "@/lib/auth/client";

// Email OTP reset: reset links need custom SMTP (FEAT-004 Agreed interfaces).
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [isPending, startTransition] = useTransition();

  function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      try {
        const { error: failure } = await authClient.emailOtp.sendVerificationOtp({
          email: email.trim(), type: "forget-password",
        });
        if (failure) setError(failure.message || "The reset code could not be sent. Please try again.");
        else setStep("code");
      } catch {
        setError("The reset code could not be sent. Please try again.");
      }
    });
  }

  function resetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    startTransition(async () => {
      try {
        const { error: failure } = await authClient.emailOtp.resetPassword({
          email: email.trim(), otp: otp.trim(), password,
        });
        if (failure) setError(failure.message || "The password could not be reset. Please try again.");
        else setStep("done");
      } catch {
        setError("The password could not be reset. Please try again.");
      }
    });
  }

  const inputClass = "w-full rounded-lg border border-border px-3.5 py-2.5 text-base text-ink bg-paper placeholder:text-muted/60 outline-none focus:ring-2 focus:ring-accent focus:border-accent transition-colors";
  const errorBox = error && (
    <p className="text-sm text-error bg-error/8 border border-error/20 rounded-lg px-3.5 py-2.5">
      {error}
    </p>
  );

  if (step === "done") {
    return (
      <div className="text-center">
        <div className="w-12 h-12 rounded-full bg-success/10 flex items-center justify-center mx-auto mb-4">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M4 10l4 4 8-8" stroke="#27AE60" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <p className="text-base font-medium text-ink">Password changed</p>
        <p className="mt-1 text-sm text-muted">Sign in with your new password.</p>
        <a href="/login" className="mt-6 inline-block text-sm text-accent hover:text-accent-dark transition-colors">
          Back to sign in
        </a>
      </div>
    );
  }

  if (step === "code") {
    return (
      <form onSubmit={resetPassword} className="flex flex-col gap-5">
        <p className="text-sm text-muted">
          If an account exists for <strong>{email}</strong>, check its inbox for a reset code.
        </p>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink" htmlFor="otp">
            Reset code
          </label>
          <input
            id="otp"
            type="text"
            inputMode="numeric"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            required
            autoComplete="one-time-code"
            className={inputClass}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-sm font-medium text-ink" htmlFor="password">
            New password
          </label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            required
            autoComplete="new-password"
            className={inputClass}
          />
        </div>

        {errorBox}

        <button
          type="submit"
          disabled={isPending}
          className="w-full py-2.5 bg-accent text-paper rounded-lg font-medium hover:bg-accent-dark transition-colors disabled:opacity-50"
        >
          {isPending ? "Saving…" : "Set new password"}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={sendCode} className="flex flex-col gap-5">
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
          className={inputClass}
        />
      </div>

      {errorBox}

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 bg-accent text-paper rounded-lg font-medium hover:bg-accent-dark transition-colors disabled:opacity-50"
      >
        {isPending ? "Sending…" : "Send reset code"}
      </button>
    </form>
  );
}
