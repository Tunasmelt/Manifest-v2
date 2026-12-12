import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/LoginForm";
import { sanitiseNext } from "@/lib/auth-navigation";

export const metadata: Metadata = { title: "Sign in" };

type Props = { searchParams: Promise<{ next?: string; error?: string }> };

export default async function LoginPage({ searchParams }: Props) {
  const { next, error } = await searchParams;
  const destination = sanitiseNext(next);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-medium text-paper">Welcome back</h1>
        <p className="mt-1.5 text-sm text-paper-muted">
          Don&apos;t have an account?{" "}
          <a href={`/signup?${new URLSearchParams({ next: destination })}`} className="text-paper-dim underline hover:text-paper transition-colors">
            Sign up
          </a>
        </p>
      </div>

      {error === "auth_callback_failed" && (
        <p className="mb-5 text-sm text-error bg-error/8 border border-error/20 rounded-lg px-3.5 py-2.5">
          Sign-in failed. Please try again.
        </p>
      )}

      <LoginForm next={destination} />
    </div>
  );
}
