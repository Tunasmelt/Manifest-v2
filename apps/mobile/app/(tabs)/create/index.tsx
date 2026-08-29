import { useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";

type CanvasFormat = "portrait" | "landscape" | "square";

type FormatOption = {
  id: CanvasFormat;
  label: string;
  description: string;
  aspectRatio: number;   // width / height
  previewW: number;
  previewH: number;
};

const FORMATS: FormatOption[] = [
  {
    id: "portrait",
    label: "Portrait",
    description: "Novels, journals, essays",
    aspectRatio: 794 / 1123,
    previewW: 64,
    previewH: 90,
  },
  {
    id: "landscape",
    label: "Landscape",
    description: "Articles, magazines, slides",
    aspectRatio: 16 / 9,
    previewW: 120,
    previewH: 68,
  },
  {
    id: "square",
    label: "Square",
    description: "Notes, poems, cards",
    aspectRatio: 1,
    previewW: 80,
    previewH: 80,
  },
];

export default function CreateScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [creating, setCreating] = useState<CanvasFormat | null>(null);

  async function handleSelect(format: CanvasFormat) {
    if (!user || creating) return;
    setCreating(format);

    // Create document
    const { data: doc, error: docErr } = await supabase
      .from("documents")
      .insert({
        owner_id: user.id,
        title: "Untitled",
        format,
        typography_preset: "novel",
        content_state: "private",
      })
      .select()
      .single();

    if (docErr || !doc) {
      setCreating(null);
      return;
    }

    // Create first blank page — check error so the editor never opens on a
    // document with 0 pages (the editor auto-recovers but this is cleaner).
    const { error: pageErr } = await supabase.from("pages").insert({
      document_id: doc.id,
      position: 0,
      content: { blocks: [] },
    });

    if (pageErr) {
      // Clean up the orphaned document so the user isn't left with a broken entry
      await supabase.from("documents").delete().eq("id", doc.id);
      setCreating(null);
      Alert.alert("Error", "Couldn't create the document. Please try again.");
      return;
    }

    setCreating(null);
    router.push(`/editor/${doc.id}`);
  }

  return (
    <SafeAreaView className="flex-1 bg-paper">
      <ScrollView contentContainerClassName="px-6 pt-10 pb-16">
        <Text className="text-2xl font-medium text-ink mb-1">New document</Text>
        <Text className="text-base text-muted mb-10">
          Choose a format to begin.
        </Text>

        <View className="gap-4">
          {FORMATS.map((fmt) => {
            const isLoading = creating === fmt.id;

            return (
              <Pressable
                key={fmt.id}
                onPress={() => handleSelect(fmt.id)}
                disabled={creating !== null}
                className={[
                  "flex-row items-center gap-5 p-5 border rounded-2xl",
                  "border-border bg-paper",
                  creating === null ? "active:bg-paper-warm" : "opacity-60",
                ].join(" ")}
              >
                {/* Page preview */}
                <View
                  className="bg-paper-sepia border border-border/60 rounded items-center justify-center flex-shrink-0"
                  style={{ width: fmt.previewW, height: fmt.previewH }}
                >
                  {isLoading ? (
                    <ActivityIndicator size="small" color="#2D9C8A" />
                  ) : (
                    <View className="gap-1 items-center px-2">
                      <View className="h-1 bg-muted/20 rounded-full" style={{ width: fmt.previewW * 0.6 }} />
                      <View className="h-1 bg-muted/15 rounded-full" style={{ width: fmt.previewW * 0.5 }} />
                      <View className="h-1 bg-muted/10 rounded-full" style={{ width: fmt.previewW * 0.55 }} />
                    </View>
                  )}
                </View>

                {/* Labels */}
                <View className="flex-1">
                  <Text className="text-base font-medium text-ink">{fmt.label}</Text>
                  <Text className="text-sm text-muted mt-0.5">{fmt.description}</Text>
                </View>

                {/* Chevron */}
                {!isLoading && (
                  <Text className="text-muted text-lg">›</Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
