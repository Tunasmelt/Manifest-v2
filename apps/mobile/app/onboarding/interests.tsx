import { useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { saveProfileInterests } from "@manifest/db/profiles";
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
    <SafeAreaView className="flex-1 bg-paper">
      <ScrollView
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 40, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <Text className="text-xs font-medium text-accent uppercase tracking-widest mb-6">
          Manifest
        </Text>
        <Text className="text-3xl font-medium text-ink mb-2">
          What draws you in?
        </Text>
        <Text className="text-base text-muted mb-10 leading-relaxed">
          Pick the kinds of writing you enjoy. We&apos;ll shape your experience around them.
          You can change this later.
        </Text>

        {/* Interest chips */}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 40 }}>
          {INTEREST_OPTIONS.map(({ id, label }) => {
            const active = selected.includes(id);
            return (
              <Pressable
                key={id}
                onPress={() => toggle(id)}
                style={{
                  paddingHorizontal: 18,
                  paddingVertical:   10,
                  borderRadius:      99,
                  borderWidth:       1.5,
                  borderColor:       active ? "#2D9C8A" : "#E5E5E0",
                  backgroundColor:   active ? "rgba(45,156,138,0.08)" : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize:   15,
                    fontWeight: active ? "600" : "400",
                    color:      active ? "#2D9C8A" : "#1A1A1A",
                  }}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {error && <Text className="mb-3 text-error">{error}</Text>}

        {/* CTA */}
        <Pressable
          onPress={() => void handleContinue()}
          disabled={loading}
          style={{
            backgroundColor: "#2D9C8A",
            borderRadius:    12,
            paddingVertical: 14,
            alignItems:      "center",
            opacity:         loading ? 0.6 : 1,
          }}
        >
          {loading ? (
            <ActivityIndicator color="#FAFAF8" />
          ) : (
            <Text
              style={{
                color:      "#FAFAF8",
                fontSize:   16,
                fontWeight: "500",
              }}
            >
              {selected.length > 0 ? "Continue" : "Skip for now"}
            </Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}
