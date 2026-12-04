import { useState } from "react";
import { View, Text, TextInput, Pressable, ActivityIndicator } from "react-native";
import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { authErrorText, resetPassword, sendPasswordResetCode } from "@/lib/neon-auth";

const inputClass = "border border-border rounded-xl px-3.5 py-3 text-base text-ink bg-paper";

export default function ForgotPasswordScreen() {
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
      <SafeAreaView className="flex-1 bg-paper items-center justify-center px-6">
        <Text className="text-xl font-medium text-ink mb-2">Password changed</Text>
        <Text className="text-sm text-muted text-center mb-8">
          Sign in with your new password.
        </Text>
        <Link href="/(auth)/login" className="text-sm text-accent">
          Back to sign in
        </Link>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-paper px-6 pt-16">
      <Text className="text-2xl font-medium text-ink mb-1">Reset password</Text>
      <Text className="text-sm text-muted mb-10">
        {step === "email"
          ? "Enter your email and we’ll send a reset code."
          : `Enter the code we sent to ${email.trim()} and a new password.`}
      </Text>

      <View className="gap-4">
        {step === "email" ? (
          <View className="gap-1.5">
            <Text className="text-sm font-medium text-ink">Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="#6B6B6B99"
              keyboardType="email-address"
              autoCapitalize="none"
              className={inputClass}
            />
          </View>
        ) : (
          <>
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink">Reset code</Text>
              <TextInput
                value={otp}
                onChangeText={setOtp}
                placeholder="123456"
                placeholderTextColor="#6B6B6B99"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                autoCapitalize="none"
                className={inputClass}
              />
            </View>
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink">New password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="At least 8 characters"
                placeholderTextColor="#6B6B6B99"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                className={inputClass}
              />
            </View>
          </>
        )}

        {error && (
          <View className="bg-error/10 border border-error/20 rounded-xl px-3.5 py-3">
            <Text className="text-sm text-error">{error}</Text>
          </View>
        )}

        <Pressable
          onPress={step === "email" ? handleSendCode : handleReset}
          disabled={loading || (step === "email" ? !email : !otp || !password)}
          className="bg-accent rounded-xl py-3.5 items-center disabled:opacity-50"
        >
          {loading ? (
            <ActivityIndicator color="#FAFAF8" />
          ) : (
            <Text className="text-paper font-medium text-base">
              {step === "email" ? "Send reset code" : "Change password"}
            </Text>
          )}
        </Pressable>

        <Link href="/(auth)/login" className="text-sm text-muted text-center mt-2">
          Back to sign in
        </Link>
      </View>
    </SafeAreaView>
  );
}
