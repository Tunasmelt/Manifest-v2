import { useState } from "react";
import { View } from "react-native";
import { Link, useRouter } from "expo-router";
import { sendPasswordResetEmail } from "firebase/auth";
import { Button, EmptyState, TextField } from "@manifest/ui";
import { AuthShell, FormError } from "@/components/auth/AuthShell";
import { authFailureMessage, mobileFirebase } from "@/lib/firebase";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleReset() {
    setError(null);
    setLoading(true);

    try {
      await sendPasswordResetEmail(mobileFirebase().auth, email.trim());
      setSent(true);
    } catch (error) {
      if ((error as { code?: string } | null)?.code === "auth/user-not-found") setSent(true);
      else setError(authFailureMessage(error, "The password reset could not be requested."));
    } finally {
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <AuthShell kicker="Reset password" title="Check your email" subtitle={`We sent a reset link to ${email}.`}>
        <EmptyState
          mark="✉"
          title="Link on its way"
          body="Open the link on this device, then sign in with your new password."
          actionLabel="Back to sign in"
          onAction={() => router.replace("/(auth)/login")}
        />
      </AuthShell>
    );
  }

  return (
    <AuthShell kicker="Reset password" title="Forgot your password?" subtitle="Enter your email and we'll send a reset link.">
      <View className="gap-5">
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
        />
        <FormError message={error} />
        <Button label="Send reset link" onPress={handleReset} loading={loading} disabled={!email} fullWidth size="lg" />
        <Link href="/(auth)/login" className="self-center py-3 font-sans-medium text-[14px] text-content-2">
          Back to sign in
        </Link>
      </View>
    </AuthShell>
  );
}
