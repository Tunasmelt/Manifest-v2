import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";

const RESERVED = new Set([
  "admin", "manifest", "support", "help", "api", "www",
  "static", "explore", "create", "read", "editor",
]);

export default function OnboardingUsernameScreen() {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { user, refreshProfile } = useAuth();
  const router = useRouter();

  const isValid = /^[a-z0-9_]{3,30}$/.test(username);

  function handleChange(text: string) {
    setUsername(text.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  }

  async function handleSubmit() {
    if (!user || !isValid) return;
    setError(null);

    if (RESERVED.has(username)) {
      setError("That username is reserved. Please choose another.");
      return;
    }

    setLoading(true);

    // Attempt the update directly — rely on the unique constraint rather than
    // a separate availability check to eliminate TOCTOU race conditions.
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ username })
      .eq("id", user.id);

    if (updateError) {
      setLoading(false);
      if (updateError.code === "23505") {
        setError("That username is already taken.");
      } else {
        setError(updateError.message);
      }
      return;
    }

    // Refresh the profile in context so RootNavigator detects the new username
    // and stops routing back to onboarding.
    await refreshProfile();

    setLoading(false);
    router.replace("/onboarding/interests");
  }

  return (
    <SafeAreaView className="flex-1 bg-paper">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <View className="flex-1 justify-center px-6">
          <Text className="text-xs font-medium text-accent uppercase tracking-widest mb-6">
            Manifest
          </Text>
          <Text className="text-3xl font-medium text-ink mb-1">One last thing</Text>
          <Text className="text-base text-muted mb-10">
            Pick a username for your public profile.
          </Text>

          <View className="gap-4">
            <View className="gap-1.5">
              <Text className="text-sm font-medium text-ink">Username</Text>
              <View className="flex-row items-center border border-border rounded-xl overflow-hidden bg-paper">
                <Text className="text-base text-muted pl-3.5">@</Text>
                <TextInput
                  value={username}
                  onChangeText={handleChange}
                  placeholder="yourname"
                  placeholderTextColor="#6B6B6B99"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  maxLength={30}
                  className="flex-1 py-3 pr-3.5 text-base text-ink"
                />
              </View>
              <Text className="text-xs text-muted">
                Letters, numbers, and underscores only. Can&apos;t be changed later.
              </Text>
            </View>

            {error && (
              <View className="bg-error/10 border border-error/20 rounded-xl px-3.5 py-3">
                <Text className="text-sm text-error">{error}</Text>
              </View>
            )}

            <Pressable
              onPress={handleSubmit}
              disabled={loading || !isValid}
              className="bg-accent rounded-xl py-3.5 items-center disabled:opacity-50"
            >
              {loading ? (
                <ActivityIndicator color="#FAFAF8" />
              ) : (
                <Text className="text-paper font-medium text-base">Continue</Text>
              )}
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
