import { useState } from "react";
import { View, Text, Pressable, ActivityIndicator, Alert, ScrollView, KeyboardAvoidingView, Platform } from "react-native";
import { palette } from "@manifest/config/tokens";
import { Avatar, TextField } from "@manifest/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { mobileMediaUrl } from "@/lib/storage";
import { uploadAvatar, useAuth } from "@/lib/auth-context";

export default function EditProfileScreen() {
  const { profile, refreshProfile } = useAuth();
  const router = useRouter();

  const [displayName,    setDisplayName]    = useState(profile?.display_name ?? "");
  const [bio,            setBio]            = useState(profile?.bio ?? "");
  const [avatarUri,      setAvatarUri]      = useState<string | null>(profile?.avatar_url ?? null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [saving,         setSaving]         = useState(false);

  // ── Pick + upload avatar ───────────────────────────────────────────────────

  async function handlePickAvatar() {
    if (avatarUploading) return;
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

    const { uri, fileSize } = result.assets[0];
    if ((fileSize ?? 0) > 10 * 1024 * 1024) {
      Alert.alert("Upload failed", "Choose an image of 10 MB or smaller.");
      return;
    }

    setAvatarUploading(true);
    try {
      // FEAT-006: PUT /v1/me/avatar on the profile API; the server reads the type from the bytes.
      const updated = await uploadAvatar(uri);
      setAvatarUri(updated.avatarUrl ? mobileMediaUrl(updated.avatarUrl) : null);
      await refreshProfile();
    } catch (error) {
      Alert.alert("Upload failed", error instanceof Error ? error.message : "Couldn't upload the avatar.");
    } finally {
      setAvatarUploading(false);
    }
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
    const biography = bio.trim();
    if (biography.length > 280) {
      Alert.alert("Profile too long", "Bio must be 280 characters or fewer.");
      return;
    }
    // Display name and bio lived on Firestore profiles; the profile API has no endpoint for them yet.
    setSaving(true);
    try {
      await refreshProfile();
      Alert.alert("Not available yet", "Display name and bio cannot be changed on the new profile service yet.");
    } finally {
      setSaving(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <SafeAreaView className="flex-1 bg-canvas" edges={["top", "bottom"]}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} className="flex-1">
        {/* Nav row */}
        <View className="flex-row items-center justify-between border-b border-line px-2">
          <Pressable onPress={() => router.back()} accessibilityRole="button" className="min-h-touch justify-center px-3">
            <Text className="font-sans-medium text-[15px] text-content-2">Cancel</Text>
          </Pressable>
          <Text accessibilityRole="header" className="font-display text-[18px] text-content">Edit profile</Text>
          <Pressable
            onPress={() => void handleSave()}
            disabled={saving || avatarUploading}
            accessibilityRole="button"
            accessibilityState={{ disabled: saving || avatarUploading, busy: saving }}
            className="min-h-touch min-w-touch items-center justify-center px-3"
          >
            {saving ? (
              <ActivityIndicator color={palette.dark.accent} size="small" />
            ) : (
              <Text className={`font-sans-semibold text-[15px] ${displayName.trim() && !avatarUploading ? "text-gold" : "text-content-muted"}`}>
                Save
              </Text>
            )}
          </Pressable>
        </View>

        <ScrollView contentContainerClassName="px-5 pb-10 pt-8" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {/* ── Avatar ─────────────────────────────────────────────────────── */}
          <View className="mb-8 items-center">
            <Pressable
              onPress={() => void handlePickAvatar()}
              disabled={avatarUploading}
              accessibilityRole="button"
              accessibilityLabel="Change photo"
              accessibilityState={{ busy: avatarUploading }}
            >
              <View style={{ opacity: avatarUploading ? 0.5 : 1 }}>
                <Avatar name={profile?.display_name || profile?.username || "?"} uri={avatarUri} size={96} ring />
              </View>
              {avatarUploading ? (
                <View className="absolute inset-0 items-center justify-center rounded-pill">
                  <ActivityIndicator color={palette.dark.accent} />
                </View>
              ) : (
                <View className="absolute bottom-0 right-0 h-8 w-8 items-center justify-center rounded-pill border-2 border-canvas bg-gold">
                  <Text className="text-[13px] text-on-gold">✎</Text>
                </View>
              )}
            </Pressable>
            <Text className="mt-3 font-sans text-[13px] text-content-muted">
              {avatarUploading ? "Uploading…" : "Tap to change photo"}
            </Text>
          </View>

          <View className="gap-6">
            <TextField
              label="Display name"
              value={displayName}
              onChangeText={setDisplayName}
              placeholder="Your name"
              maxLength={60}
              autoCapitalize="words"
            />
            <View>
              <TextField
                label="Bio"
                value={bio}
                onChangeText={setBio}
                placeholder="A few words about you…"
                multiline
                maxLength={300}
              />
              <Text className={`mt-1.5 text-right font-mono text-[11px] ${bio.trim().length > 280 ? "text-danger" : "text-content-muted"}`}>
                {bio.length}/280
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
