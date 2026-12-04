import "../global.css";
import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { ActivityIndicator, Pressable, Text, View, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Fraunces_400Regular_Italic } from "@expo-google-fonts/fraunces/400Regular_Italic";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { SourceSerif4_400Regular } from "@expo-google-fonts/source-serif-4/400Regular";
import { SourceSerif4_400Regular_Italic } from "@expo-google-fonts/source-serif-4/400Regular_Italic";
import { SourceSerif4_600SemiBold } from "@expo-google-fonts/source-serif-4/600SemiBold";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_500Medium } from "@expo-google-fonts/geist/500Medium";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { JetBrainsMono_500Medium } from "@expo-google-fonts/jetbrains-mono/500Medium";
import { palette } from "@manifest/config/tokens";
import { ToastProvider } from "@manifest/ui";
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
    <View className="flex-1 bg-canvas">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.dark.bg }, animation: "fade" }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="read/[id]" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
      </Stack>
      {group !== "read" && (loading || (!neonEditorPreview && user && !profile)) && (
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", gap: 16, backgroundColor: palette.dark.bg }]}>
          <Text className="font-display text-[34px] text-content">Manifest</Text>
          <ActivityIndicator color={palette.dark.accent} accessibilityLabel="Loading account" />
          {user && (
            <>
              <Text className="font-sans text-[15px] text-content-2">Preparing your profile…</Text>
              <Pressable onPress={() => void signOut()} className="min-h-touch justify-center px-4" accessibilityRole="button">
                <Text className="font-sans-medium text-[15px] text-gold">Sign out</Text>
              </Pressable>
            </>
          )}
        </View>
      )}
    </View>
  );
}

export default function RootLayout() {
  // Until fonts load, text falls back to the system face; nothing waits on them.
  useFonts({
    Fraunces_400Regular_Italic,
    Fraunces_500Medium,
    SourceSerif4_400Regular,
    SourceSerif4_400Regular_Italic,
    SourceSerif4_600SemiBold,
    Geist_400Regular,
    Geist_500Medium,
    Geist_600SemiBold,
    JetBrainsMono_500Medium,
  });
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
