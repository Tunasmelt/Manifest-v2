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
import { SafeAreaView } from "react-native-safe-area-context";
import { claimUsername, isClaimableUsername } from "@manifest/db/profiles";
import { mobileFirebase } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";

export default function OnboardingUsernameScreen() {
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { user, refreshProfile } = useAuth();

  const isValid = isClaimableUsername(username);

  function handleChange(text: string) {
    setUsername(text.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  }

  async function handleSubmit() {
    if (!user || !isValid) return;
    setError(null);
    setLoading(true);
    try {
      await claimUsername(mobileFirebase().db, user.id, username);
      await refreshProfile();
    } catch (error) {
      setError(error instanceof Error ? error.message : "The username could not be saved.");
    } finally {
      setLoading(false);
    }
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
