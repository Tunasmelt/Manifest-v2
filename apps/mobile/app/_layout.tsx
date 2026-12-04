import "../global.css";
import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "@/lib/auth-context";
import { neonEditorPreview } from "@/lib/neon-editor";

function RootNavigator() {
  const { user, profile, loading, signOut } = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const [group, page] = segments as readonly string[];

  useEffect(() => {
    if (loading || (!neonEditorPreview && group === "read")) return;
    if (!user) {
      if (group !== "(auth)") router.replace("/(auth)/login");
      return;
    }
    if (neonEditorPreview) {
      if (group !== "editor" && !(group === "(tabs)" && page === "create")) router.replace("/(tabs)/create");
      return;
    }
    if (!profile) return;
    if (profile.username.startsWith("user_")) {
      if (group !== "onboarding" || page !== "username") router.replace("/onboarding/username");
    } else if (profile.interests == null) {
      if (group !== "onboarding" || page !== "interests") router.replace("/onboarding/interests");
    } else if (group === "(auth)" || group === "onboarding") {
      router.replace("/(tabs)/home");
    }
  }, [user, profile, loading, group, page, router]);

  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="read/[id]" options={{ presentation: "fullScreenModal" }} />
      </Stack>
      {group !== "read" && (loading || (!neonEditorPreview && user && !profile)) && (
        <View className="absolute inset-0 items-center justify-center gap-4 bg-paper">
          <ActivityIndicator accessibilityLabel="Loading account" />
          {user && (
            <>
              <Text className="text-ink">Preparing your profile…</Text>
              <Pressable onPress={() => void signOut()}>
                <Text className="text-accent">Sign out</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <RootNavigator />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
