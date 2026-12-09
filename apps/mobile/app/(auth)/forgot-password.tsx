import { useState } from "react";
import { View } from "react-native";
import { Link, useRouter } from "expo-router";
import { Button, EmptyState, TextField } from "@manifest/ui";
import { AuthShell, FormError } from "@/components/auth/AuthShell";
import { authErrorText, resetPassword, sendPasswordResetCode } from "@/lib/neon-auth";

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"email" | "code" | "done">("email");
  const [loading, setLoading] = useState(false);

  async function handleSendCode() {
    setError(null);
    setLoading(true);
    try {
      await sendPasswordResetCode(email.trim());
      setStep("code");
    } catch (error) {
      setError(authErrorText(error, "The reset code could not be sent."));
    } finally {
      setLoading(false);
    }
  }

  async function handleReset() {
    setError(null);
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    try {
      await resetPassword({ email: email.trim(), otp: otp.trim(), password });
      setStep("done");
    } catch (error) {
      setError(authErrorText(error, "The password could not be reset."));
    } finally {
      setLoading(false);
    }
  }

  if (step === "done") {
    return (
      <AuthShell kicker="Reset password" title="Password changed" subtitle="Sign in with your new password.">
        <EmptyState mark="✓" title="Ready to sign in" actionLabel="Back to sign in" onAction={() => router.replace("/(auth)/login")} />
      </AuthShell>
    );
  }

  return (
    <AuthShell kicker="Reset password" title="Forgot your password?" subtitle={step === "email" ? "Enter your email and we’ll send a reset code." : "Enter the emailed code and your new password."}>
      <View className="gap-5">
        {step === "email" ? (
          <TextField label="Email" value={email} onChangeText={setEmail} placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" />
        ) : (
          <>
            <TextField label="Reset code" value={otp} onChangeText={setOtp} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" />
            <TextField label="New password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoCapitalize="none" autoComplete="new-password" />
          </>
        )}
        <FormError message={error} />
        <Button label={step === "email" ? "Send reset code" : "Change password"} onPress={step === "email" ? handleSendCode : handleReset} loading={loading} disabled={step === "email" ? !email : !otp || !password} fullWidth size="lg" />
        <Link href="/(auth)/login" className="self-center py-3 font-sans-medium text-[14px] text-content-2">Back to sign in</Link>
      </View>
    </AuthShell>
  );
}
