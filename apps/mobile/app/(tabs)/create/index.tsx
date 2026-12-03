import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileFirebase } from "@/lib/firebase";
import { sendDocumentCommand } from "@manifest/db/documents";
import { useAuth } from "@/lib/auth-context";
import { mobileNeonEditor, neonEditorPreview } from "@/lib/neon-editor";
import { DocumentSchema } from "@manifest/types";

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
  const [preset, setPreset] = useState<"novel" | "journal" | "magazine">("novel");
  const [documentId, setDocumentId] = useState("");

  async function handleSelect(format: CanvasFormat) {
    if (!user || creating) return;
    setCreating(format);

    try {
      const command = { kind: "create", format, typographyPreset: preset } as const;
      const { document } = await (neonEditorPreview
        ? mobileNeonEditor(command)
        : sendDocumentCommand(mobileFirebase().functions, command));
      router.push(`/editor/${document.id}`);
    } catch {
      Alert.alert("Error", "Couldn't create the document. Please try again.");
    } finally {
      setCreating(null);
    }
  }

  return (
    <SafeAreaView className="flex-1 bg-paper">
      <ScrollView contentContainerClassName="px-6 pt-10 pb-16">
        {neonEditorPreview && (
          <View className="gap-2 mb-8">
            <Text className="text-ink">Neon editor preview</Text>
            <TextInput
              accessibilityLabel="Document ID"
              className="border border-border rounded-lg px-3 py-2 text-ink"
              value={documentId}
              onChangeText={setDocumentId}
              placeholder="Document ID"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Pressable
              accessibilityRole="button"
              disabled={!DocumentSchema.shape.id.safeParse(documentId.trim()).success}
              onPress={() => router.push(`/editor/${documentId.trim()}`)}
            >
              <Text className="text-accent">Open document</Text>
            </Pressable>
          </View>
        )}
        <Text className="text-2xl font-medium text-ink mb-1">New document</Text>
        <Text className="text-base text-muted mb-10">
          Choose a format to begin.
        </Text>

        <Text className="text-sm text-muted mb-2">Typography</Text>
        <View className="flex-row gap-2 mb-6">
          {(["novel", "journal", "magazine"] as const).map((value) => (
            <Pressable
              key={value}
              disabled={creating !== null}
              onPress={() => setPreset(value)}
              accessibilityRole="radio"
              accessibilityState={{ checked: value === preset }}
              className={`border rounded-lg px-3 py-2 ${value === preset ? "border-accent" : "border-border"}`}
            >
              <Text className="text-ink capitalize">{value}</Text>
            </Pressable>
          ))}
        </View>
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
