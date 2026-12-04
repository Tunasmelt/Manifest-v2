import { useState } from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import { createUserWithEmailAndPassword } from "firebase/auth";
import { Button, TextField } from "@manifest/ui";
import { AuthShell, FormError, OrDivider } from "@/components/auth/AuthShell";
import { authFailureMessage, mobileFirebase } from "@/lib/firebase";
import { signInWithGoogle } from "@/lib/oauth";

export default function SignUpScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSignUp() {
    setError(null);

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      await createUserWithEmailAndPassword(mobileFirebase().auth, email.trim(), password);
    } catch (error) {
      setError(authFailureMessage(error, "Sign-up failed. Please try again."));
    } finally {
      setLoading(false);
    }
    // Navigation handled by RootNavigator on session change → onboarding
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    const { error } = await signInWithGoogle();
    setGoogleLoading(false);
    if (error) setError(error);
    // Navigation handled by RootNavigator on session change → onboarding
  }

  return (
    <AuthShell kicker="Create account" title="Start writing" subtitle="Create your Manifest account.">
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

        <Button label="Create account" onPress={handleSignUp} loading={loading} disabled={!email || !password} fullWidth size="lg" />
        <OrDivider />
        <Button label="Continue with Google" variant="secondary" icon="G" onPress={handleGoogleSignIn} loading={googleLoading} fullWidth />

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
