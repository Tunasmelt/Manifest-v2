import { useState } from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  ActivityIndicator,
  Alert,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";

// ── Avatar upload helpers ──────────────────────────────────────────────────────

async function uploadAvatarToStorage(
  userId:   string,
  uri:      string,
  mimeType: string
): Promise<{ url: string } | { error: string }> {
  // Read file as ArrayBuffer via fetch (works for both file:// and content:// URIs)
  let blob: Blob;
  try {
    const res = await fetch(uri);
    blob = await res.blob();
  } catch {
    return { error: "Could not read image file." };
  }

  const ext  = mimeType.split("/")[1] ?? "jpg";
  const path = `${userId}/avatar.${ext}`;

  // Use the dedicated "avatars" bucket (public-read, separate quota)
  const { error: uploadErr } = await supabase.storage
    .from("avatars")
    .upload(path, blob, { contentType: mimeType, upsert: true });

  if (uploadErr) return { error: uploadErr.message };

  const { data } = supabase.storage
    .from("avatars")
    .getPublicUrl(path);

  // Bust cache
  return { url: `${data.publicUrl}?t=${Date.now()}` };
}

// ── Screen ─────────────────────────────────────────────────────────────────────

export default function EditProfileScreen() {
  const { profile, user, refreshProfile } = useAuth();
  const router = useRouter();

  const [displayName,    setDisplayName]    = useState(profile?.display_name ?? "");
  const [bio,            setBio]            = useState(profile?.bio ?? "");
  const [avatarUri,      setAvatarUri]      = useState<string | null>(profile?.avatar_url ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [saving,         setSaving]         = useState(false);

  // ── Pick + upload avatar ───────────────────────────────────────────────────

  async function handlePickAvatar() {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== "granted") {
      Alert.alert(
        "Permission needed",
        "Allow photo library access in Settings to change your avatar."
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect:        [1, 1],
      quality:       0.85,
    });

    if (result.canceled || !result.assets[0]) return;

    const asset    = result.assets[0];
    const mimeType = asset.mimeType ?? "image/jpeg";

    setAvatarUploading(true);

    const uploadResult = await uploadAvatarToStorage(
      user!.id,
      asset.uri,
      mimeType
    );

    setAvatarUploading(false);

    if ("error" in uploadResult) {
      Alert.alert("Upload failed", uploadResult.error);
      return;
    }

    // Persist URL to profile row
    const { error: updateErr } = await supabase
      .from("profiles")
      .update({ avatar_url: uploadResult.url })
      .eq("id", user!.id);

    if (updateErr) {
      Alert.alert("Error", updateErr.message);
      return;
    }

    setAvatarUri(uploadResult.url);
    await refreshProfile();
  }

  // ── Save display name + bio ────────────────────────────────────────────────

  async function handleSave() {
    if (!profile) return;
    const trimmed = displayName.trim();
    if (!trimmed) {
      Alert.alert("Display name is required.");
      return;
    }
    if (trimmed.length > 60) {
      Alert.alert("Display name must be 60 characters or fewer.");
      return;
    }
    setSaving(true);
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: trimmed, bio: bio.trim() || null })
      .eq("id", profile.id);

    if (error) {
      setSaving(false);
      Alert.alert("Error", error.message);
      return;
    }

    await refreshProfile();
    setSaving(false);
    router.back();
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView className="flex-1 bg-paper" edges={["top", "bottom"]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <ScrollView
          contentContainerStyle={{ paddingHorizontal: 24, paddingBottom: 40 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Nav row */}
          <View
            style={{
              flexDirection:  "row",
              alignItems:     "center",
              justifyContent: "space-between",
              paddingTop:     24,
              marginBottom:   32,
            }}
          >
            <Pressable onPress={() => router.back()} hitSlop={12}>
              <Text style={{ fontSize: 16, color: "#6B6B6B" }}>Cancel</Text>
            </Pressable>
            <Text style={{ fontSize: 16, fontWeight: "600", color: "#1A1A1A" }}>
              Edit Profile
            </Text>
            <Pressable
              onPress={() => void handleSave()}
              disabled={saving || avatarUploading}
              hitSlop={12}
            >
              {saving ? (
                <ActivityIndicator color="#2D9C8A" size="small" />
              ) : (
                <Text
                  style={{
                    fontSize:   16,
                    fontWeight: "600",
                    color:      displayName.trim() && !avatarUploading ? "#2D9C8A" : "#6B6B6B",
                  }}
                >
                  Save
                </Text>
              )}
            </Pressable>
          </View>

          {/* ── Avatar ─────────────────────────────────────────────────────── */}
          <View style={{ alignItems: "center", marginBottom: 32 }}>
            <Pressable
              onPress={() => void handlePickAvatar()}
              disabled={avatarUploading}
              style={{ position: "relative" }}
            >
              {/* Circle */}
              <View
                style={{
                  width:           88,
                  height:          88,
                  borderRadius:    44,
                  backgroundColor: "#E5E5E0",
                  overflow:        "hidden",
                  alignItems:      "center",
                  justifyContent:  "center",
                  opacity:         avatarUploading ? 0.5 : 1,
                }}
              >
                {avatarUri ? (
                  <Image
                    source={{ uri: avatarUri }}
                    style={{ width: "100%", height: "100%" }}
                  />
                ) : (
                  <Text style={{ fontSize: 32, fontWeight: "500", color: "#6B6B6B" }}>
                    {(profile?.display_name[0] ?? "?").toUpperCase()}
                  </Text>
                )}
              </View>

              {/* Upload spinner overlay */}
              {avatarUploading && (
                <View
                  style={{
                    position:        "absolute",
                    inset:           0,
                    borderRadius:    44,
                    backgroundColor: "rgba(255,255,255,0.6)",
                    alignItems:      "center",
                    justifyContent:  "center",
                  }}
                >
                  <ActivityIndicator color="#2D9C8A" />
                </View>
              )}

              {/* Edit badge */}
              {!avatarUploading && (
                <View
                  style={{
                    position:        "absolute",
                    bottom:          0,
                    right:           0,
                    width:           26,
                    height:          26,
                    borderRadius:    13,
                    backgroundColor: "#2D9C8A",
                    alignItems:      "center",
                    justifyContent:  "center",
                    borderWidth:     2,
                    borderColor:     "#FAFAF8",
                  }}
                >
                  <Text style={{ color: "#FAFAF8", fontSize: 12, lineHeight: 14 }}>✏</Text>
                </View>
              )}
            </Pressable>

            <Text
              style={{
                marginTop:  8,
                fontSize:   12,
                color:      "#6B6B6B",
              }}
            >
              {avatarUploading ? "Uploading…" : "Tap to change photo"}
            </Text>
          </View>

          {/* ── Display name ───────────────────────────────────────────────── */}
          <View style={{ marginBottom: 20 }}>
            <Text
              style={{
                fontSize:     13,
                fontWeight:   "500",
                color:        "#1A1A1A",
                marginBottom: 6,
              }}
            >
              Display name
            </Text>
            <TextInput
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              placeholderTextColor="#6B6B6B99"
              maxLength={60}
              autoCapitalize="words"
              style={{
                borderWidth:       1,
                borderColor:       "#E5E5E0",
                borderRadius:      12,
                paddingHorizontal: 16,
                paddingVertical:   12,
                fontSize:          16,
                color:             "#1A1A1A",
                backgroundColor:   "#FAFAF8",
              }}
            />
          </View>

          {/* ── Bio ────────────────────────────────────────────────────────── */}
          <View>
            <Text
              style={{
                fontSize:     13,
                fontWeight:   "500",
                color:        "#1A1A1A",
                marginBottom: 6,
              }}
            >
              Bio
            </Text>
            <TextInput
              value={bio}
              onChangeText={setBio}
              placeholder="A few words about you…"
              placeholderTextColor="#6B6B6B99"
              multiline
              maxLength={300}
              textAlignVertical="top"
              style={{
                borderWidth:       1,
                borderColor:       "#E5E5E0",
                borderRadius:      12,
                paddingHorizontal: 16,
                paddingVertical:   12,
                fontSize:          16,
                color:             "#1A1A1A",
                backgroundColor:   "#FAFAF8",
                minHeight:         120,
              }}
            />
            <Text
              style={{
                fontSize:  11,
                color:     "#6B6B6B",
                textAlign: "right",
                marginTop: 4,
              }}
            >
              {bio.length}/300
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
