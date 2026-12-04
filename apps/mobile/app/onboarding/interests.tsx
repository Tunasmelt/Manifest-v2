import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { saveProfileInterests } from "@manifest/db/profiles";
import { Button } from "@manifest/ui";
import { FormError } from "@/components/auth/AuthShell";
import { StepHeader } from "@/components/onboarding/StepHeader";
import { mobileFirebase } from "@/lib/firebase";
import { useAuth } from "@/lib/auth-context";

const INTEREST_OPTIONS: { id: string; label: string; description: string }[] = [
  { id: "fiction",   label: "Fiction",   description: "Short stories & invented worlds" },
  { id: "essays",    label: "Essays",    description: "Personal essays & longform prose" },
  { id: "poetry",    label: "Poetry",    description: "Verse in all its forms"           },
  { id: "novel",     label: "Novel",     description: "Serialised novels & chapters"     },
  { id: "letters",   label: "Letters",   description: "Epistolary writing & dispatches"  },
  { id: "criticism", label: "Criticism", description: "Reviews, analysis & critique"     },
  { id: "travel",    label: "Travel",    description: "Journals, place, & wandering"     },
  { id: "notes",     label: "Notes",     description: "Fragments, lists & thinking aloud"},
];

export default function OnboardingInterestsScreen() {
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading]   = useState(false);
  const { user, refreshProfile } = useAuth();

  function toggle(id: string) {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleContinue() {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      await saveProfileInterests(mobileFirebase().db, user.id, selected);
      await refreshProfile();
    } catch {
      setError("Your interests could not be saved. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="px-6 pb-10 pt-8" showsVerticalScrollIndicator={false}>
        <StepHeader
          step={2}
          total={2}
          title="What draws you in?"
          subtitle="Pick the kinds of writing you enjoy. You can change this later."
        />

        {/* 2 × 4 interest tiles, gold outline when selected (DESIGN.md FEAT-004) */}
        <View className="mb-8 flex-row flex-wrap justify-between gap-y-3">
          {INTEREST_OPTIONS.map(({ id, label, description }) => {
            const active = selected.includes(id);
            return (
              <Pressable
                key={id}
                onPress={() => toggle(id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: active }}
                accessibilityLabel={`${label}. ${description}`}
                className={`min-h-[96px] w-[48.5%] justify-between rounded-lg border p-4 ${
                  active ? "border-gold bg-state-scheduled-bg" : "border-line bg-surface"
                }`}
              >
                <View className="flex-row items-start justify-between">
                  <Text className={`font-display text-[19px] ${active ? "text-gold" : "text-content"}`}>{label}</Text>
                  <View className={`h-5 w-5 items-center justify-center rounded-pill border ${active ? "border-gold bg-gold" : "border-line-strong"}`}>
                    {active ? <Text className="text-[11px] text-on-gold">✓</Text> : null}
                  </View>
                </View>
                <Text className="mt-3 font-sans text-[12px] leading-[17px] text-content-muted">{description}</Text>
              </Pressable>
            );
          })}
        </View>

        <View className="gap-4">
          <FormError message={error} />
          <Button
            label={selected.length > 0 ? `Continue · ${selected.length} chosen` : "Skip for now"}
            variant={selected.length > 0 ? "primary" : "secondary"}
            onPress={() => void handleContinue()}
            loading={loading}
            fullWidth
            size="lg"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
