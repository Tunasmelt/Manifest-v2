import { useState } from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import { authErrorText, signUpEmail, signInGoogle } from "@/lib/neon-auth";
import { Button, TextField } from "@manifest/ui";
import { AuthShell, FormError } from "@/components/auth/AuthShell";

export default function SignUpScreen() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<"email" | "google" | null>(null);

  async function handleSignUp() {
    if (loading) return;
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading("email");
    try {
      await signUpEmail({ email: email.trim(), password, name: name.trim() || "New writer" });
    } catch (error) {
      setError(authErrorText(error, "Sign-up failed. Please try again."));
    } finally {
      setLoading(null);
    }
    // Navigation handled by RootNavigator on session change → onboarding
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
    <AuthShell kicker="Create account" title="Start writing" subtitle="Create your Manifest account.">
      <View className="gap-5">
        <TextField label="Name" value={name} onChangeText={setName} placeholder="Your name" autoComplete="name" maxLength={60} />
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          placeholder="At least 8 characters"
          helper="At least 8 characters."
          secureTextEntry
          autoCapitalize="none"
          autoComplete="new-password"
        />

        <FormError message={error} />

        <Button label="Create account" onPress={handleSignUp} loading={loading === "email"} disabled={!!loading || !email || !password} fullWidth size="lg" />
        <Button label="Continue with Google" onPress={handleGoogleSignIn} loading={loading === "google"} disabled={!!loading} variant="secondary" fullWidth size="lg" />

        <View className="mt-2 flex-row items-center justify-center">
          <Text className="font-sans text-[14px] text-content-muted">Already have an account? </Text>
          <Link href="/(auth)/login" className="py-3 font-sans-medium text-[14px] text-gold-text">
            Sign in
          </Link>
        </View>
      </View>
    </AuthShell>
  );
}
