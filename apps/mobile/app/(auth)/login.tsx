import { useState } from "react";
import { Text, View } from "react-native";
import { Link } from "expo-router";
import { signInWithEmailAndPassword } from "firebase/auth";
import { Button, TextField } from "@manifest/ui";
import { AuthShell, FormError, OrDivider } from "@/components/auth/AuthShell";
import { authFailureMessage, mobileFirebase } from "@/lib/firebase";
import { signInWithGoogle } from "@/lib/oauth";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function handleSignIn() {
    setError(null);
    setLoading(true);

    try {
      await signInWithEmailAndPassword(mobileFirebase().auth, email.trim(), password);
    } catch (error) {
      setError(authFailureMessage(error, "Sign-in failed. Please try again."));
    } finally {
      setLoading(false);
    }
    // Navigation handled by RootNavigator on session change
  }

  async function handleGoogleSignIn() {
    setError(null);
    setGoogleLoading(true);
    const { error } = await signInWithGoogle();
    setGoogleLoading(false);
    if (error) setError(error);
    // Navigation handled by RootNavigator on session change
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

        <Button label="Sign in" onPress={handleSignIn} loading={loading} disabled={!email || !password} fullWidth size="lg" />
        <OrDivider />
        <Button label="Continue with Google" variant="secondary" icon="G" onPress={handleGoogleSignIn} loading={googleLoading} fullWidth />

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
