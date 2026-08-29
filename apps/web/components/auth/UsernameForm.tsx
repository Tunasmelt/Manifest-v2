"use client";

import { useState, useEffect, useTransition } from "react";
import { claimUsername } from "@/lib/actions/profile";

type Props = { next?: string | undefined };

export function UsernameForm({ next }: Props) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [isPending, startTransition] = useTransition();

  const isValid = /^[a-z0-9_]{3,30}$/.test(username);

  // Live availability hint (debounced 600 ms)
  useEffect(() => {
    if (!isValid) {
      setAvailable(null);
      return;
    }
    setChecking(true);
    setAvailable(null);

    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/check-username?username=${encodeURIComponent(username)}`);
        const { available } = await res.json() as { available: boolean };
        setAvailable(available);
      } catch {
        // silently ignore network errors — server will validate on submit
      } finally {
        setChecking(false);
      }
    }, 600);

    return () => clearTimeout(timer);
  }, [username, isValid]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const fd = new FormData();
    fd.append("username", username);
    if (next) fd.append("next", next);

    startTransition(async () => {
      const result = await claimUsername(fd);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-paper-dim" htmlFor="username">
          Username
        </label>
        <div className="relative">
          <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-paper-muted text-base select-none">
            @
          </span>
          <input
            id="username"
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
            placeholder="yourname"
            maxLength={30}
            required
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            className={[
              "w-full rounded-lg border pl-8 pr-3.5 py-2.5 text-base text-paper bg-ink2 placeholder:text-paper-soft outline-none focus:ring-2 transition-colors",
              available === true
                ? "border-sage focus:ring-sage/30 focus:border-sage"
                : available === false
                ? "border-ember focus:ring-ember/30 focus:border-ember"
                : "border-ink4 focus:ring-gold/30 focus:border-gold",
            ].join(" ")}
          />
          {/* Availability indicator */}
          {isValid && (
            <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs">
              {checking ? (
                <span className="text-paper-muted">…</span>
              ) : available === true ? (
                <span className="text-sage">✓</span>
              ) : available === false ? (
                <span className="text-ember">✗</span>
              ) : null}
            </span>
          )}
        </div>
        <p className="text-xs text-paper-muted">
          3–30 characters. Letters, numbers, and underscores only.
        </p>
      </div>

      {error && (
        <p className="text-sm text-ember bg-ember/8 border border-ember/20 rounded-lg px-3.5 py-2.5">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={isPending || !isValid || available === false}
        className="w-full py-2.5 bg-gold text-ink rounded-lg font-medium hover:bg-gold-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isPending ? "Claiming…" : "Claim username"}
      </button>
    </form>
  );
}
