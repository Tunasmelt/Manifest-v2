import { useCallback, useRef, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ActivityIndicator,
  ScrollView,
  Alert,
} from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { brand, elevation, typeScale } from "@manifest/config/tokens";
import { Button, Skeleton } from "@manifest/ui";
import { ScreenTitle } from "@/components/ui/Chip";
import { DocumentRow, SectionHeader, relativeTime } from "@/components/library/DocumentRow";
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

const PRESETS = [
  { id: "novel", label: "Novel" },
  { id: "journal", label: "Journal" },
  { id: "magazine", label: "Magazine" },
] as const;

const shadow = {
  shadowColor: elevation.mid.shadowColor,
  shadowOpacity: elevation.mid.shadowOpacity,
  shadowRadius: elevation.mid.shadowRadius,
  shadowOffset: { width: 0, height: elevation.mid.shadowOffsetY },
  elevation: elevation.mid.elevation,
};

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
    <SafeAreaView className="flex-1 bg-canvas" edges={["top"]}>
      <ScrollView contentContainerClassName="px-5 pb-16 pt-6">
        <ScreenTitle kicker="Write" title="New document">
          <Text className="mt-1 font-sans text-[15px] text-content-2">Pick a typography preset, then a format to begin.</Text>
        </ScreenTitle>

        <SectionHeader label="Typography preset" />
        <View className="mt-4 flex-row gap-3" accessibilityRole="radiogroup">
          {PRESETS.map(({ id, label }) => {
            const selected = id === preset;
            return (
              <Pressable
                key={id}
                disabled={creating !== null}
                onPress={() => setPreset(id)}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected, disabled: creating !== null }}
                accessibilityLabel={`${label} typography`}
                className={`flex-1 items-center rounded-lg border px-2 pb-3 pt-4 ${selected ? "border-gold bg-state-scheduled-bg" : "border-line bg-surface"}`}
              >
                <Text style={{ fontFamily: typeScale[id].display.fontFamily }} className={`text-[30px] leading-[36px] ${selected ? "text-gold" : "text-content"}`}>
                  Aa
                </Text>
                <Text className={`mt-2 font-sans-medium text-[13px] ${selected ? "text-gold" : "text-content"}`}>{label}</Text>
                <Text className="mt-0.5 font-mono text-[10px] text-content-muted">
                  {typeScale[id].body.fontSize}px · 1.75
                </Text>
              </Pressable>
            );
          })}
        </View>

        <SectionHeader label="Format" />
        <View className="mt-4 gap-3">
          {FORMATS.map((fmt) => {
            const isLoading = creating === fmt.id;
            return (
              <Pressable
                key={fmt.id}
                onPress={() => handleSelect(fmt.id)}
                disabled={creating !== null}
                accessibilityRole="button"
                accessibilityLabel={`Create a ${fmt.label.toLowerCase()} document. ${fmt.description}`}
                accessibilityState={{ busy: isLoading, disabled: creating !== null }}
                className={`flex-row items-center gap-5 rounded-lg border bg-surface p-4 ${isLoading ? "border-gold" : "border-line"} ${creating !== null && !isLoading ? "opacity-50" : ""}`}
              >
                <View className="h-[96px] w-[124px] items-center justify-center rounded-md bg-raised">
                  <View
                    className="items-center justify-center rounded-[3px] bg-page"
                    style={{ width: fmt.previewW * 0.85, height: fmt.previewH * 0.85, ...shadow }}
                  >
                    {isLoading ? (
                      <ActivityIndicator size="small" color={brand.oxblood} />
                    ) : (
                      <View className="w-full gap-1 px-2">
                        <View className="h-[3px] w-2/3 rounded-pill bg-[#14110F]/40" />
                        <View className="h-[2px] w-full rounded-pill bg-[#14110F]/15" />
                        <View className="h-[2px] w-5/6 rounded-pill bg-[#14110F]/15" />
                      </View>
                    )}
                  </View>
                </View>
                <View className="flex-1">
                  <Text className="font-display text-[20px] text-content">{fmt.label}</Text>
                  <Text className="mt-1 font-sans text-[13px] leading-[19px] text-content-muted">{fmt.description}</Text>
                </View>
                <Text className="text-[20px] text-content-muted">›</Text>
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
  const router = useRouter();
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
    <View className="mt-2">
      <SectionHeader label="Preview documents" {...(!loading ? { count: documents.items.length } : {})} />
      {documents.items.map((document) => (
        <View key={document.id} className="flex-row items-center">
          <View className="flex-1">
            <DocumentRow
              title={document.title}
              format={document.format}
              meta={`${document.pageCount} ${document.pageCount === 1 ? "page" : "pages"} · ${relativeTime(document.updatedAt)}`}
              onPress={() => router.push(`/editor/${document.id}`)}
            />
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${document.title}`}
            accessibilityState={{ disabled: deleting !== null }}
            disabled={deleting !== null}
            className="min-h-touch min-w-touch items-center justify-center self-stretch border-b border-line pl-2"
            onPress={() => confirmDelete(document)}
          >
            <Text className={`font-sans-medium text-[13px] ${deleting === document.id ? "text-content-muted" : "text-danger"}`}>
              {deleting === document.id ? "Deleting…" : "Delete"}
            </Text>
          </Pressable>
        </View>
      ))}
      {loading && (
        <View className="gap-3 pt-3" accessibilityLabel="Loading preview documents">
          <Skeleton height={56} rounded="md" />
          <Skeleton height={56} rounded="md" />
        </View>
      )}
      {error && (
        <Text accessibilityRole="alert" className="pt-4 font-sans text-[14px] text-danger">
          Could not load preview documents.
        </Text>
      )}
      {!loading && !error && documents.items.length === 0 && (
        <Text className="pt-4 font-sans text-[14px] text-content-muted">No preview documents yet.</Text>
      )}
      {!loading && (error || documents.nextCursor) && (
        <View className="items-start pt-3">
          <Button label={error ? "Try again" : "Load more documents"} variant="ghost" size="sm" onPress={() => void load(documents.nextCursor ?? undefined)} />
        </View>
      )}
    </View>
  );
}
