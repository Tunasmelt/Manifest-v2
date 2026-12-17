import type { Metadata } from "next";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { sanitiseNext } from "@/lib/auth-navigation";

export const metadata: Metadata = { title: "Create account" };

type Props = { searchParams: Promise<{ next?: string }> };

export default async function SignUpPage({ searchParams }: Props) {
  const { next } = await searchParams;
  const destination = sanitiseNext(next);

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-medium text-paper">Start writing</h1>
        <p className="mt-1.5 text-sm text-paper-muted">
          Already have an account?{" "}
          <a href={`/login?${new URLSearchParams({ next: destination })}`} className="text-paper-dim underline hover:text-paper transition-colors">
            Sign in
          </a>
        </p>
      </div>

      <SignUpForm next={destination} />
    </div>
  );
}
