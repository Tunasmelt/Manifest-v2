"use client";

import { useState, useTransition } from "react";
import { claimUsername } from "@/lib/actions/profile";

type Props = { next?: string | undefined };

// Availability is decided by the profile API on submit (409 when taken).
export function UsernameForm({ next }: Props) {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isValid = /^[a-z0-9_]{3,30}$/.test(username) && !username.startsWith("user_");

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
            className="w-full rounded-lg border border-ink4 pl-8 pr-3.5 py-2.5 text-base text-paper bg-ink2 placeholder:text-paper-soft outline-none focus:ring-2 focus:ring-gold/30 focus:border-gold transition-colors"
          />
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
        disabled={isPending || !isValid}
        className="w-full py-2.5 bg-gold text-ink rounded-lg font-medium hover:bg-gold-dim transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {isPending ? "Claiming…" : "Claim username"}
      </button>
    </form>
  );
}
