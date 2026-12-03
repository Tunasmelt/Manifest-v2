import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { Link } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { createUserWithEmailAndPassword } from "firebase/auth";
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
    <SafeAreaView className="flex-1 bg-paper">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerClassName="flex-1 justify-center px-6 py-12"
          keyboardShouldPersistTaps="handled"
        >
          <Text className="text-3xl font-medium text-ink mb-1">Start writing</Text>
          <Text className="text-base text-muted mb-10">
            Create your Manifest account.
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
                autoComplete="email"
                className="border border-border rounded-xl px-3.5 py-3 text-base text-ink bg-paper"
              />
            </View>

            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink">Password</Text>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="At least 8 characters"
                placeholderTextColor="#6B6B6B99"
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
                className="border border-border rounded-xl px-3.5 py-3 text-base text-ink bg-paper"
              />
            </View>

            {error && (
              <View className="bg-error/10 border border-error/20 rounded-xl px-3.5 py-3">
                <Text className="text-sm text-error">{error}</Text>
              </View>
            )}

            <Pressable
              onPress={handleSignUp}
              disabled={loading || !email || !password}
              className="bg-accent rounded-xl py-3.5 items-center mt-2 disabled:opacity-50"
            >
              {loading ? (
                <ActivityIndicator color="#FAFAF8" />
              ) : (
                <Text className="text-paper font-medium text-base">Create account</Text>
              )}
            </Pressable>

            <View className="flex-row items-center gap-3 mt-2">
              <View className="flex-1 h-px bg-border" />
              <Text className="text-xs text-muted">or</Text>
              <View className="flex-1 h-px bg-border" />
            </View>

            <Pressable
              onPress={handleGoogleSignIn}
              disabled={googleLoading}
              className="border border-border rounded-xl py-3.5 items-center disabled:opacity-50"
            >
              {googleLoading ? (
                <ActivityIndicator color="#1A1A1A" />
              ) : (
                <Text className="text-ink font-medium text-base">Continue with Google</Text>
              )}
            </Pressable>

            <View className="flex-row justify-center mt-2">
              <Text className="text-sm text-muted">Already have an account? </Text>
              <Link href="/(auth)/login" className="text-sm text-ink underline">
                Sign in
              </Link>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
