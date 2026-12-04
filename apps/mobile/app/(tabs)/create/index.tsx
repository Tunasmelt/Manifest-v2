import { useCallback, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { Link, useFocusEffect, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { mobileFirebase } from "@/lib/firebase";
import { DbError } from "@manifest/db";
import { sendDocumentCommand } from "@manifest/db/documents";
import type { NeonDocumentCursor, NeonDocumentList } from "@manifest/db/neon-editor";
import { useAuth } from "@/lib/auth-context";
import { mobileNeonEditor, neonEditorPreview } from "@/lib/neon-editor";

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
        {neonEditorPreview && user && <PreviewDocuments key={user.id} ownerId={user.id} />}
      </ScrollView>
    </SafeAreaView>
  );
}

function PreviewDocuments({ ownerId }: { ownerId: string }) {
  const [documents, setDocuments] = useState<NeonDocumentList>({ items: [], nextCursor: null });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const activeDelete = useRef<string | null>(null);
  const deleted = useRef(new Set<string>());
  const request = useRef(0);

  const load = useCallback(async (cursor?: NeonDocumentCursor) => {
    const pending = ++request.current;
    setLoading(true);
    setError(false);
    try {
      const { items, nextCursor } = await mobileNeonEditor({ kind: "list", ...(cursor && { cursor }) });
      if (pending !== request.current) return;
      setDocuments((previous) => {
        const owned = items.filter((document) => document.ownerId === ownerId && !deleted.current.has(document.id));
        if (!cursor) return { items: owned, nextCursor };
        const ids = new Set(previous.items.map((document) => document.id));
        return { items: [...previous.items, ...owned.filter((document) => !ids.has(document.id))], nextCursor };
      });
    } catch {
      if (pending === request.current) setError(true);
    } finally {
      if (pending === request.current) setLoading(false);
    }
  }, [ownerId]);

  useFocusEffect(useCallback(() => {
    setDocuments({ items: [], nextCursor: null });
    void load();
    return () => { request.current++; };
  }, [load]));

  function confirmDelete(document: NeonDocumentList["items"][number]) {
    if (activeDelete.current) return;
    Alert.alert(`Delete “${document.title}”?`, "The document and all its pages will be permanently deleted.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          if (activeDelete.current) return;
          activeDelete.current = document.id;
          setDeleting(document.id);
          try {
            await mobileNeonEditor({
              kind: "deleteDocument", documentId: document.id, expectedUpdatedAt: document.updatedAt,
            });
            deleted.current.add(document.id);
            setDocuments((previous) => ({
              ...previous, items: previous.items.filter(({ id }) => id !== document.id),
            }));
          } catch (error) {
            const failure = DbError.from(error);
            Alert.alert("Couldn't delete the document", failure.kind === "conflict" ? failure.message : "Try again.");
          } finally {
            activeDelete.current = null;
            setDeleting(null);
          }
        },
      },
    ]);
  }

  return (
    <View className="mt-8 gap-2">
      <Text accessibilityRole="header" className="text-xl font-medium text-ink">Preview documents</Text>
      {documents.items.map((document) => (
        <View key={document.id} className="flex-row items-center gap-2 rounded-xl border border-border pr-2">
          <Link href={`/editor/${document.id}`} asChild>
            <Pressable accessibilityRole="link" className="flex-1 rounded-xl px-4 py-3">
              <Text className="font-medium text-ink">{document.title}</Text>
              <Text className="text-sm text-muted">
                {document.pageCount} {document.pageCount === 1 ? "page" : "pages"} · {new Date(document.updatedAt).toLocaleString()}
              </Text>
            </Pressable>
          </Link>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${document.title}`}
            accessibilityState={{ disabled: deleting !== null }}
            disabled={deleting !== null}
            className="min-h-11 justify-center rounded px-3"
            onPress={() => confirmDelete(document)}
          >
            <Text className="text-accent">{deleting === document.id ? "Deleting…" : "Delete"}</Text>
          </Pressable>
        </View>
      ))}
      {loading && <ActivityIndicator accessibilityLabel="Loading preview documents" />}
      {error && <Text accessibilityRole="alert" className="text-sm text-accent">Could not load preview documents.</Text>}
      {!loading && !error && documents.items.length === 0 && <Text className="text-muted">No preview documents yet.</Text>}
      {!loading && (error || documents.nextCursor) && (
        <Pressable accessibilityRole="button" className="self-start p-2"
          onPress={() => void load(documents.nextCursor ?? undefined)}>
          <Text className="text-accent">{error ? "Try again" : "Load more documents"}</Text>
        </Pressable>
      )}
    </View>
  );
}
