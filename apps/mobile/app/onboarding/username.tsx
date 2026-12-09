import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button, TextField } from "@manifest/ui";
import { FormError } from "@/components/auth/AuthShell";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { profileRequest, useAuth } from "@/lib/auth-context";

// Same rules as the database check constraint (FEAT-004); the API has the final word.
const RESERVED = new Set(["admin", "manifest", "support", "help", "api", "www", "static", "explore", "create", "read", "editor"]);
function isClaimableUsername(name: string) {
  return /^[a-z0-9_]{3,30}$/.test(name) && !name.startsWith("user_") && !RESERVED.has(name);
}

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
      await profileRequest("PUT", "/v1/me/username", { username });
      await refreshProfile();
    } catch (error) {
      const status = (error as { status?: number } | null)?.status;
      setError(status === 409 ? "That username is taken."
        : error instanceof Error ? error.message : "The username could not be saved.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow px-6 pb-10 pt-8" keyboardShouldPersistTaps="handled">
          <StepHeader step={1} total={2} title="Choose your username" subtitle="It names your profile and every document you publish." />
          <View className="gap-5">
            <TextField
              label="Username"
              value={username}
              onChangeText={handleChange}
              placeholder="@yourname"
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="off"
              maxLength={30}
              helper="Letters, numbers and underscores. You can't change it later."
            />
            <FormError message={error} />
          </View>
          <View className="flex-1" />
          <Button label="Continue" onPress={handleSubmit} loading={loading} disabled={!isValid} fullWidth size="lg" style={{ marginTop: 32 }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
