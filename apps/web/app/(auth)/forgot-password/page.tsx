import type { Metadata } from "next";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";

export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <div>
      <div className="mb-8">
        <h1 className="text-2xl font-medium text-ink">Reset your password</h1>
        <p className="mt-1.5 text-sm text-muted">
          We&apos;ll send a link to your email.{" "}
          <a href="/login" className="text-ink underline hover:text-accent transition-colors">
            Back to sign in
          </a>
        </p>
      </div>

      <ForgotPasswordForm />
    </div>
  );
}
