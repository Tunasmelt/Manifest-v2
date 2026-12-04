import { Text, View } from "react-native";

/** Onboarding progress (DESIGN.md FEAT-004): a segmented bar with a mono step count. */
export function StepHeader({ step, total, title, subtitle }: { step: number; total: number; title: string; subtitle: string }) {
  return (
    <View className="mb-8">
      <View className="mb-6 flex-row gap-1.5" accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: step }}>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} className={`h-1 flex-1 rounded-pill ${i < step ? "bg-gold" : "bg-line"}`} />
        ))}
      </View>
      <Text className="font-mono text-[11px] uppercase tracking-[1.5px] text-content-muted">
        Step {step} of {total}
      </Text>
      <Text className="mt-2 font-display text-[30px] leading-[36px] text-content" accessibilityRole="header">
        {title}
      </Text>
      <Text className="mt-2 font-sans text-[15px] leading-[23px] text-content-2">{subtitle}</Text>
    </View>
  );
}
