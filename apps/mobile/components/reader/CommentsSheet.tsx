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
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { commentRow, sendReaderInteraction } from "@manifest/db/interactions";
import { mobileFirebase } from "@/lib/firebase";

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
  isLegacy?: boolean;
  onClose:    () => void;
};

// ── CommentsSheet ──────────────────────────────────────────────────────────────

export function CommentsSheet({
  visible,
  documentId,
  pageId,
  blockId,
  isLegacy = true,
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
        if (!isLegacy) {
          const result = await sendReaderInteraction(mobileFirebase().functions, { kind: "listComments", documentId, pageId });
          if (active) setComments(result.filter(comment => comment.blockId === blockId).map(commentRow));
          return;
        }
        const { data, error } = await supabase
          .from("paragraph_comments")
          .select(`id, block_id, body, created_at, user_id, profiles(username, display_name, avatar_url)`)
          .eq("document_id", documentId)
          .eq("page_id", pageId)
          .eq("block_id", blockId)
          .order("created_at", { ascending: true });
        if (error) throw error;
        if (active) setComments((data ?? []) as unknown as CommentRow[]);
      } catch {
        if (active) setError("Could not load comments.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => { active = false; };
  }, [visible, documentId, pageId, blockId, isLegacy]);

  async function submit() {
    if (!body.trim() || loading || posting || !user) return;
    setPosting(true);
    setError(null);

    try {
      if (isLegacy) {
        const { data, error } = await supabase
          .from("paragraph_comments")
          .insert({ document_id: documentId, page_id: pageId, block_id: blockId, user_id: user.id, body: body.trim() })
          .select(`id, block_id, body, created_at, user_id, profiles(username, display_name, avatar_url)`)
          .single();
        if (error) throw error;
        setComments(prev => [...prev, data as unknown as CommentRow]);
      } else {
        const result = await sendReaderInteraction(mobileFirebase().functions, {
          kind: "addComment", documentId, pageId, blockId, body: body.trim(),
        });
        setComments(prev => [...prev, commentRow(result)]);
      }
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
      if (isLegacy) {
        const { error } = await supabase.from("paragraph_comments").delete().eq("id", id).eq("user_id", user.id);
        if (error) throw error;
      } else {
        await sendReaderInteraction(mobileFirebase().functions, { kind: "deleteComment", documentId, commentId: id });
      }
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
      <SafeAreaView style={{ flex: 1, backgroundColor: "#1A1713" }} edges={["top", "bottom"]}>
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
              borderBottomColor: "#332C25",
            }}
          >
            <Text
              style={{
                fontFamily:    "SpaceMono",
                fontSize:      11,
                letterSpacing: 1.2,
                color:         "#8A8275",
                textTransform: "uppercase",
              }}
            >
              Comments
            </Text>
            <Pressable onPress={onClose} hitSlop={12}>
              <Text style={{ color: "#5C5648", fontSize: 20, lineHeight: 22 }}>×</Text>
            </Pressable>
          </View>

          {/* Comment list */}
          {loading ? (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <ActivityIndicator color="#D4A24C" />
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
                    fontStyle:  "italic",
                    color:      "#3A342C",
                    fontFamily: "serif",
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

          {error && <Text accessibilityRole="alert" style={{ color: "#C75A3A", padding: 12 }}>{error}</Text>}

          {/* Compose */}
          {user ? (
            <View
              style={{
                borderTopWidth:  1,
                borderTopColor:  "#332C25",
                padding:         14,
                gap:             8,
              }}
            >
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="Leave a comment…"
                placeholderTextColor="#3A342C"
                multiline
                maxLength={500}
                style={{
                  backgroundColor: "#14110F",
                  borderRadius:    10,
                  borderWidth:     1,
                  borderColor:     "#332C25",
                  padding:         12,
                  color:           "#F2EDE3",
                  fontSize:        14,
                  minHeight:       72,
                  textAlignVertical: "top",
                }}
              />
              <Pressable
                onPress={() => void submit()}
                disabled={!body.trim() || loading || posting}
                style={{
                  backgroundColor: body.trim() && !posting ? "#D4A24C" : "#2A2520",
                  borderRadius:    8,
                  padding:         10,
                  alignItems:      "center",
                }}
              >
                <Text
                  style={{
                    color:      body.trim() && !posting ? "#14110F" : "#3A342C",
                    fontFamily: "SpaceMono",
                    fontSize:   12,
                    fontWeight: "700",
                    letterSpacing: 0.5,
                  }}
                >
                  {posting ? "Posting…" : "Post Comment"}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: "#332C25" }}>
              <Text style={{ color: "#3A342C", fontSize: 12, fontFamily: "SpaceMono", letterSpacing: 0.5 }}>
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
        backgroundColor: "#14110F",
        borderRadius:    8,
        borderWidth:     1,
        borderColor:     "#262220",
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
            backgroundColor: "#2A2520",
            alignItems:      "center",
            justifyContent:  "center",
          }}
        >
          <Text style={{ color: "#5C5648", fontSize: 10, fontWeight: "700" }}>
            {(comment.profiles?.display_name ?? "?").slice(0, 2).toUpperCase()}
          </Text>
        </View>

        <Text style={{ flex: 1, color: "#C4BBA9", fontSize: 13, fontWeight: "600" }}>
          {comment.profiles?.display_name ?? "Anonymous"}
          {comment.profiles?.username ? " @" + comment.profiles.username : ""}
        </Text>

        <Text style={{ color: "#3A342C", fontSize: 10 }}>
          {formatRelative(comment.created_at)}
        </Text>

        {isMine && (
          <Pressable onPress={onDelete} hitSlop={8} accessibilityRole="button" accessibilityLabel="Delete comment">
            <Text style={{ color: "#3A342C", fontSize: 16 }}>×</Text>
          </Pressable>
        )}
      </View>

      <Text style={{ color: "#C4BBA9", fontSize: 14, lineHeight: 20 }}>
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
