"use client";

import { useState, useTransition } from "react";
import { authClient } from "@/lib/auth/client";
import { authErrorText } from "@/lib/auth/errors";
import { onboardingPath, signedInCallbackURL } from "@/lib/auth-navigation";

export function SignUpForm({ next }: { next?: string | undefined }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmEmail, setConfirmEmail] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    startTransition(async () => {
      try {
        const { data, error: failure } = await authClient.signUp.email({
          email: email.trim(), password, name: name.trim() || "New writer",
        });
        if (failure) {
          setError(authErrorText(failure, "Sign-up failed. Please try again."));
          return;
        }
        // No session token means Neon Auth wants the email confirmed first.
        if (!data?.token) {
          setConfirmEmail(true);
          return;
        }
        window.location.assign(onboardingPath("username", next));
      } catch (thrown) {
        setError(authErrorText(thrown, "Sign-up failed. Please try again."));
      }
    });
  }

  function handleGoogle() {
    setError(null);
    startTransition(async () => {
      try {
        const { error: failure } = await authClient.signIn.social({
          provider: "google",
          callbackURL: signedInCallbackURL(window.location.origin, next),
        });
        if (failure) setError(failure.message || "Google sign-in failed. Please try again.");
      } catch {
        setError("Google sign-in failed. Please try again.");
      }
    });
  }

  if (confirmEmail) {
    return (
      <div className="text-center">
        <div
          className="w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-4"
          style={{ background: "rgba(122,148,114,0.14)" }}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path d="M3 10l5 5 9-9" stroke="#7A9472" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <p className="text-base font-medium text-paper">Check your inbox</p>
        <p className="mt-1 text-sm text-paper-muted">
          We sent a confirmation email to <strong className="text-paper-dim">{email}</strong>.
          <br />Follow it to activate your account.
        </p>
        <a
          href="/login"
          className="mt-6 inline-block text-sm text-gold hover:text-gold-dim transition-colors"
        >
          Back to sign in
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-paper-dim" htmlFor="name">
          Name
        </label>
        <input
          id="name"
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={60}
          autoComplete="name"
          className="w-full rounded-lg border border-ink4 px-3.5 py-2.5 text-base text-paper bg-ink2 placeholder:text-paper-soft outline-none focus:ring-2 focus:ring-gold/40 focus:border-gold transition-colors"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-paper-dim" htmlFor="email">
          Email
        </label>
        <input
          id="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          required
          autoComplete="email"
          className="w-full rounded-lg border border-ink4 px-3.5 py-2.5 text-base text-paper bg-ink2 placeholder:text-paper-soft outline-none focus:ring-2 focus:ring-gold/40 focus:border-gold transition-colors"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-paper-dim" htmlFor="password">
          Password
        </label>
        <input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="At least 8 characters"
          required
          autoComplete="new-password"
          className="w-full rounded-lg border border-ink4 px-3.5 py-2.5 text-base text-paper bg-ink2 placeholder:text-paper-soft outline-none focus:ring-2 focus:ring-gold/40 focus:border-gold transition-colors"
        />
      </div>

      {error && (
        <p className="text-sm text-ember bg-ember/8 border border-ember/20 rounded-lg px-3.5 py-2.5">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending}
        className="w-full py-2.5 bg-gold text-ink rounded-lg font-medium hover:bg-gold-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isPending ? "Creating account…" : "Create account"}
      </button>

      <div className="relative flex items-center gap-3">
        <div className="flex-1 h-px bg-ink4" />
        <span className="text-xs text-paper-muted">or</span>
        <div className="flex-1 h-px bg-ink4" />
      </div>

      <button
        type="button"
        onClick={handleGoogle}
        disabled={isPending}
        className="w-full py-2.5 border border-ink4 text-paper-dim rounded-lg font-medium hover:bg-ink3 hover:border-ink-line transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
      >
        <GoogleIcon />
        Continue with Google
      </button>

      <p className="text-xs text-paper-muted text-center">
        By creating an account you agree to our{" "}
        <a href="/terms" className="underline hover:text-paper-dim">Terms</a>{" "}
        and{" "}
        <a href="/privacy" className="underline hover:text-paper-dim">Privacy Policy</a>.
      </p>
    </form>
  );
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none">
      <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853"/>
      <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/>
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
    </svg>
  );
}
