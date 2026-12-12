import { useState } from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import { authErrorText, signInEmail, signInGoogle } from "@/lib/neon-auth";
import { Button, TextField } from "@manifest/ui";
import { AuthShell, FormError } from "@/components/auth/AuthShell";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<"email" | "google" | null>(null);

  async function handleSignIn() {
    if (loading) return;
    setError(null);
    setLoading("email");

    try {
      await signInEmail({ email: email.trim(), password });
    } catch (error) {
      setError(authErrorText(error, "Sign-in failed. Please try again."));
    } finally {
      setLoading(null);
    }
    // Navigation handled by RootNavigator on session change
  }

  async function handleGoogleSignIn() {
    if (loading) return;
    setError(null);
    setLoading("google");
    try {
      await signInGoogle();
    } catch (failure) {
      setError(authErrorText(failure, "Google sign-in failed. Please try again."));
    } finally {
      setLoading(null);
    }
  }

  return (
    <AuthShell kicker="Sign in" title="Welcome back" subtitle="Sign in to continue writing.">
      <View className="gap-5">
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <View>
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            placeholder="••••••••"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
          />
          <Link href="/(auth)/forgot-password" className="self-end py-3 font-sans-medium text-[13px] text-gold-text">
            Forgot password?
          </Link>
        </View>

        <FormError message={error} />

        <Button label="Sign in" onPress={handleSignIn} loading={loading === "email"} disabled={!!loading || !email || !password} fullWidth size="lg" />
        <Button label="Continue with Google" onPress={handleGoogleSignIn} loading={loading === "google"} disabled={!!loading} variant="secondary" fullWidth size="lg" />

        <View className="mt-2 flex-row items-center justify-center">
          <Text className="font-sans text-[14px] text-content-muted">Don&apos;t have an account? </Text>
          <Link href="/(auth)/signup" className="py-3 font-sans-medium text-[14px] text-gold-text">
            Sign up
          </Link>
        </View>
      </View>
    </AuthShell>
  );
}
