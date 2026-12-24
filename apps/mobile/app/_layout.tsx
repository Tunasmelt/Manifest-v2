import "../global.css";
import { useEffect } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { ActivityIndicator, Pressable, StatusBar, Text, View, StyleSheet } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts } from "expo-font";
import { Fraunces_400Regular_Italic } from "@expo-google-fonts/fraunces/400Regular_Italic";
import { Fraunces_500Medium } from "@expo-google-fonts/fraunces/500Medium";
import { SourceSerif4_400Regular } from "@expo-google-fonts/source-serif-4/400Regular";
import { SourceSerif4_400Regular_Italic } from "@expo-google-fonts/source-serif-4/400Regular_Italic";
import { SourceSerif4_600SemiBold } from "@expo-google-fonts/source-serif-4/600SemiBold";
import { Geist_400Regular } from "@expo-google-fonts/geist/400Regular";
import { Geist_600SemiBold } from "@expo-google-fonts/geist/600SemiBold";
import { Figtree_400Regular } from "@expo-google-fonts/figtree/400Regular";
import { Figtree_500Medium } from "@expo-google-fonts/figtree/500Medium";
import { Figtree_600SemiBold } from "@expo-google-fonts/figtree/600SemiBold";
import { DMMono_500Medium } from "@expo-google-fonts/dm-mono/500Medium";
import { palette } from "@manifest/config/tokens";
import { ToastProvider } from "@manifest/ui";
import { AuthProvider, useAuth } from "@/lib/auth-context";

function RootNavigator() {
  const { user, profile, loading, signOut } = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const [group, page] = segments as readonly string[];
  const publicRoute = group === "read" || group === "author" || group === "collections" || group === "collection";

  useEffect(() => {
    if (loading || publicRoute) return;
    if (!user) {
      if (group !== "(auth)") router.replace("/(auth)/login");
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
  }, [user, profile, loading, group, page, publicRoute, router]);

  return (
    <View className="flex-1 bg-canvas">
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.dark.bg }, animation: "fade" }}>
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="read/[id]" options={{ presentation: "fullScreenModal", animation: "slide_from_bottom" }} />
      </Stack>
      {!publicRoute && (loading || (user && !profile)) && (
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
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    DMMono_500Medium,
    // Magazine typography preset.
    Geist_400Regular,
    Geist_600SemiBold,
  });
  return (
    <SafeAreaProvider>
      <StatusBar barStyle="light-content" backgroundColor={palette.dark.bg} />
      <AuthProvider>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
