import { useState } from "react";
import { View, Text, TextInput, Pressable, ActivityIndicator } from "react-native";
import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { sendPasswordResetEmail } from "firebase/auth";
import { authFailureMessage, mobileFirebase } from "@/lib/firebase";

export default function ForgotPasswordScreen() {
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
      <SafeAreaView className="flex-1 bg-paper items-center justify-center px-6">
        <Text className="text-xl font-medium text-ink mb-2">Check your email</Text>
        <Text className="text-sm text-muted text-center mb-8">
          We sent a reset link to {email}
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
        Enter your email and we&apos;ll send a reset link.
      </Text>

      <View className="gap-4">
        <View className="gap-1.5">
          <Text className="text-sm font-medium text-ink">Email</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="#6B6B6B99"
            keyboardType="email-address"
            autoCapitalize="none"
            className="border border-border rounded-xl px-3.5 py-3 text-base text-ink bg-paper"
          />
        </View>

        {error && (
          <View className="bg-error/10 border border-error/20 rounded-xl px-3.5 py-3">
            <Text className="text-sm text-error">{error}</Text>
          </View>
        )}

        <Pressable
          onPress={handleReset}
          disabled={loading || !email}
          className="bg-accent rounded-xl py-3.5 items-center disabled:opacity-50"
        >
          {loading ? (
            <ActivityIndicator color="#FAFAF8" />
          ) : (
            <Text className="text-paper font-medium text-base">Send reset link</Text>
          )}
        </Pressable>

        <Link href="/(auth)/login" className="text-sm text-muted text-center mt-2">
          Back to sign in
        </Link>
      </View>
    </SafeAreaView>
  );
}
