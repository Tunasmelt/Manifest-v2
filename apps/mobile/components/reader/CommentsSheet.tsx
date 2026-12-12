import { useState, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  FlatList,
  Pressable,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/lib/auth-context";
import { commentRow } from "@manifest/db/interactions";
import { mobileNeonInteract } from "@/lib/neon-editor";
import { fonts, palette } from "@manifest/config/tokens";

const ui = palette.dark;

// ── Types ──────────────────────────────────────────────────────────────────────

type CommentRow = {
  id:         string;
  block_id:   string;
  body:       string;
  created_at: string;
  user_id:    string | null;
  profiles:   { username: string; display_name: string; avatar_url: string | null } | null;
};

type Props = {
  visible:    boolean;
  documentId: string;
  pageId:     string;
  blockId:    string;
  onClose:    () => void;
};

// ── CommentsSheet ──────────────────────────────────────────────────────────────

export function CommentsSheet({
  visible,
  documentId,
  pageId,
  blockId,
  onClose,
}: Props) {
  const { user } = useAuth();

  const [comments, setComments] = useState<CommentRow[]>([]);
  const [loading,  setLoading]  = useState(false);
  const [body,     setBody]     = useState("");
  const [posting,  setPosting]  = useState(false);
  const [error,    setError]    = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    let active = true;
    setLoading(true);
    setError(null);
    setComments([]);

    async function load() {
      try {
        const result = await mobileNeonInteract({ kind: "comments", documentId, pageId });
        if (active) setComments(result.filter(comment => comment.blockId === blockId).map(commentRow));
      } catch {
        if (active) setError("Could not load comments.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [visible, documentId, pageId, blockId]);

  async function submit() {
    if (!body.trim() || loading || posting || !user) return;
    setPosting(true);
    setError(null);

    try {
      const result = await mobileNeonInteract({
        kind: "addComment", documentId, pageId, blockId, body: body.trim(),
      });
      setComments(prev => [...prev, commentRow(result)]);
      setBody("");
    } catch {
      setError("Could not post comment.");
    } finally {
      setPosting(false);
    }
  }

  async function deleteComment(id: string) {
    if (!user || posting) return;
    setPosting(true);
    setError(null);
    try {
      await mobileNeonInteract({ kind: "deleteComment", documentId, commentId: id });
      setComments(prev => prev.filter(comment => comment.id !== id));
    } catch {
      setError("Could not delete comment.");
    } finally {
      setPosting(false);
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: ui.surface }} edges={["top", "bottom"]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* Header */}
          <View
            style={{
              flexDirection:  "row",
              alignItems:     "center",
              justifyContent: "space-between",
              padding:        16,
              borderBottomWidth: 1,
              borderBottomColor: ui.border,
            }}
          >
            <Text
              style={{
                fontFamily:    fonts.mono,
                fontSize:      11,
                letterSpacing: 1.2,
                color:         ui.textMuted,
                textTransform: "uppercase",
              }}
            >
              Comments
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close comments"
              style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: ui.textMuted, fontSize: 20, lineHeight: 22 }}>×</Text>
            </Pressable>
          </View>

          {/* Comment list */}
          {loading ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator color={ui.accent} />
            </View>
          ) : (
            <FlatList
              data={comments}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
              ListEmptyComponent={
                <Text
                  style={{
                    textAlign:  "center",
                    marginTop:  60,
                    fontSize:   15,
                    color:      ui.textMuted,
                    fontFamily: fonts.serifItalic,
                  }}
                >
                  No comments yet.
                </Text>
              }
              renderItem={({ item }) => (
                <CommentItem
                  comment={item}
                  isMine={item.user_id === user?.id}
                  onDelete={() => void deleteComment(item.id)}
                />
              )}
            />
          )}

          {error && <Text accessibilityRole="alert" style={{ color: ui.danger, padding: 12, fontFamily: fonts.sans, fontSize: 14 }}>{error}</Text>}

          {/* Compose */}
          {user ? (
            <View
              style={{
                borderTopWidth:  1,
                borderTopColor:  ui.border,
                padding:         14,
                gap:             8,
              }}
            >
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="Leave a comment…"
                placeholderTextColor={ui.textMuted}
                multiline
                maxLength={500}
                style={{
                  backgroundColor: ui.bg,
                  borderRadius:    10,
                  borderWidth:     1,
                  borderColor:     ui.border,
                  padding:         12,
                  color:           ui.text,
                  fontFamily:      fonts.sans,
                  fontSize:        15,
                  minHeight:       72,
                  textAlignVertical: "top",
                }}
              />
              <Pressable
                onPress={() => void submit()}
                disabled={!body.trim() || loading || posting}
                style={{
                  backgroundColor: body.trim() && !posting ? ui.accent : ui.surfaceRaised,
                  borderRadius:    8,
                  padding:         10,
                  alignItems:      "center",
                }}
              >
                <Text
                  style={{
                    color:      body.trim() && !posting ? ui.onAccent : ui.textMuted,
                    fontFamily: fonts.mono,
                    fontSize:   12,
                    letterSpacing: 0.5,
                  }}
                >
                  {posting ? "Posting…" : "Post Comment"}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: ui.border }}>
              <Text style={{ color: ui.textMuted, fontSize: 12, fontFamily: fonts.mono, letterSpacing: 0.5 }}>
                Sign in to comment
              </Text>
            </View>
          )}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

// ── CommentItem ────────────────────────────────────────────────────────────────

function CommentItem({
  comment,
  isMine,
  onDelete,
}: {
  comment:  CommentRow;
  isMine:   boolean;
  onDelete: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: ui.bg,
        borderRadius:    8,
        borderWidth:     1,
        borderColor:     ui.surfaceRaised,
        padding:         12,
        gap:             6,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {/* Avatar initials */}
        <View
          style={{
            width:           28,
            height:          28,
            borderRadius:    14,
            backgroundColor: ui.surfaceRaised,
            alignItems:      "center",
            justifyContent:  "center",
          }}
        >
          <Text style={{ color: ui.textMuted, fontSize: 10, fontFamily: fonts.sansSemiBold }}>
            {(comment.profiles?.display_name ?? "?").slice(0, 2).toUpperCase()}
          </Text>
        </View>

        <Text style={{ flex: 1, color: ui.textSecondary, fontSize: 13, fontFamily: fonts.sansSemiBold }}>
          {comment.profiles?.display_name ?? "Anonymous"}
          {comment.profiles?.username ? " @" + comment.profiles.username : ""}
        </Text>

        <Text style={{ color: ui.textMuted, fontSize: 11, fontFamily: fonts.mono }}>
          {formatRelative(comment.created_at)}
        </Text>

        {isMine && (
          <Pressable onPress={onDelete} accessibilityRole="button" accessibilityLabel="Delete comment"
            style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: ui.textMuted, fontSize: 16 }}>×</Text>
          </Pressable>
        )}
      </View>

      <Text style={{ color: ui.text, fontSize: 15, lineHeight: 24, fontFamily: fonts.serif }}>
        {comment.body}
      </Text>
    </View>
  );
}

// ── Utility ────────────────────────────────────────────────────────────────────

function formatRelative(iso: string): string {
  const delta = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(delta / 60_000);
  if (mins < 1)  return "now";
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}
