import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

/** Auth layout (DESIGN.md FEAT-004): ink background, Fraunces wordmark centred above the form. */
export function AuthShell({ kicker, title, subtitle, children }: { kicker: string; title: string; subtitle: string; children: ReactNode }) {
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
        <ScrollView contentContainerClassName="flex-grow justify-center px-6 py-12" keyboardShouldPersistTaps="handled">
          <View className="mb-10 items-center">
            <Text className="font-display text-[40px] leading-[46px] text-content" accessibilityRole="header">
              Manifest
            </Text>
            <View className="mt-3 h-px w-10 bg-gold" />
          </View>
          <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">{kicker}</Text>
          <Text className="mt-2 font-display text-[28px] leading-[34px] text-content">{title}</Text>
          <Text className="mb-8 mt-2 font-sans text-[15px] leading-[23px] text-content-2">{subtitle}</Text>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Inline form error, announced to screen readers. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View className="rounded-md border border-danger/30 bg-danger/10 px-4 py-3" accessibilityLiveRegion="polite">
      <Text className="font-sans text-[14px] leading-[20px] text-danger">{message}</Text>
    </View>
  );
}

export function OrDivider() {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-px flex-1 bg-line" />
      <Text className="font-mono text-[11px] uppercase tracking-[1.2px] text-content-muted">or</Text>
      <View className="h-px flex-1 bg-line" />
    </View>
  );
}
