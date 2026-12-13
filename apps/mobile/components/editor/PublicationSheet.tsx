import { useRef, useState } from "react";
import { Modal, View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { canTransition } from "@manifest/core";
import { fonts, palette } from "@manifest/config/tokens";
import { DbError } from "@manifest/db";
import { Button } from "@manifest/ui";
import { publicationTime, type MobilePublicationCommand, type NeonPublication } from "@/lib/publication";

const ui = palette.dark;

export function PublicationSheet({ visible, documentId, publication, busy, refreshError, onRefresh, onChange, onClose }: {
  visible: boolean; documentId: string; publication: NeonPublication; busy: boolean; refreshError: string | undefined;
  onRefresh(): Promise<void>; onChange(command: MobilePublicationCommand): Promise<void>; onClose(): void;
}) {
  // Keep retry inputs when the modal closes or a request fails.
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState<string>();
  const submitting = useRef(false);
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const disabled = busy || !!refreshError;
  let preview: string | undefined;
  try { if (date && time) preview = publicationTime(date, time); } catch { /* Validate visibly on submit. */ }

  async function submit(command: () => MobilePublicationCommand) {
    if (disabled || submitting.current) return;
    submitting.current = true;
    setError(undefined);
    try { await onChange(command()); }
    catch (failure) {
      setError(failure instanceof DbError ? failure.message : "Couldn't change publication. Your writing and schedule inputs are kept. Try again.");
    } finally { submitting.current = false; }
  }

  return <Modal visible={visible} animationType="slide" onRequestClose={() => { if (!busy && !submitting.current) onClose(); }} presentationStyle="pageSheet">
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 20 }}>
          <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 24 }}>Publication</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close publication controls" disabled={busy}
            accessibilityState={{ disabled: busy }} onPress={onClose} style={{ minHeight: 48, minWidth: 64, alignItems: "flex-end", justifyContent: "center" }}>
            <Text style={{ color: ui.accent, fontFamily: fonts.sansMedium }}>Done</Text>
          </Pressable>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
          <Text accessibilityLiveRegion="polite" style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Current state: {publication.contentState}</Text>
          <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>{publication.contentState === "draft" && publication.draftToken ? "Draft link available" : "Draft link unavailable"}</Text>
          <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>First published: {publication.publishedAt ? new Date(publication.publishedAt).toLocaleString() : "Not published yet"}</Text>
          <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Scheduled: {publication.scheduledPublishAt ? `${new Date(publication.scheduledPublishAt).toLocaleString()} (${zone})` : "Not scheduled"}</Text>
          {busy && <Text accessibilityLiveRegion="polite" style={{ color: ui.accent, fontFamily: fonts.sans }}>Saving and checking publication…</Text>}
          {!!(refreshError || error) && <Text accessibilityRole="alert" style={{ color: ui.text, fontFamily: fonts.sans }}>{refreshError || error}</Text>}
          {refreshError && <Button label="Retry publication status" onPress={() => void onRefresh()} disabled={busy} variant="secondary" size="lg" fullWidth />}
          {(["private", "draft", "public"] as const).filter(state => canTransition(publication.contentState, state).ok).map(state =>
            <Button key={state} label={state === "public" ? "Publish now" : state === "private" ? "Make private" : publication.contentState === "public" ? "Return to draft" : "Make draft"}
              onPress={() => void submit(() => ({ kind: "publication", documentId, nextState: state }))} disabled={disabled} variant="secondary" size="lg" fullWidth />)}
          {publication.contentState === "public" ? <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Return to draft before scheduling.</Text> : <>
            <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 21 }}>Schedule publication</Text>
            <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Use your device time ({zone}), in 24-hour format. A repeated clock-change hour uses its first occurrence.</Text>
            <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Date (YYYY-MM-DD)</Text>
            <TextInput accessibilityLabel="Publication date" placeholder="YYYY-MM-DD" placeholderTextColor={ui.textMuted} value={date} onChangeText={setDate}
              editable={!busy} autoCapitalize="none" autoCorrect={false} maxLength={10} selectionColor={ui.accent}
              style={{ color: ui.text, minHeight: 48, borderWidth: 1, borderColor: ui.border, borderRadius: 10, padding: 12, fontFamily: fonts.mono }} />
            <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Time (HH:mm)</Text>
            <TextInput accessibilityLabel="Publication time" placeholder="HH:mm" placeholderTextColor={ui.textMuted} value={time} onChangeText={setTime}
              editable={!busy} autoCapitalize="none" autoCorrect={false} maxLength={5} selectionColor={ui.accent}
              style={{ color: ui.text, minHeight: 48, borderWidth: 1, borderColor: ui.border, borderRadius: 10, padding: 12, fontFamily: fonts.mono }} />
            {preview && <Text accessibilityLiveRegion="polite" style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Will publish: {new Date(preview).toLocaleString()} ({zone})</Text>}
            <Button label={publication.scheduledPublishAt ? "Reschedule publication" : "Schedule publication"}
              onPress={() => void submit(() => ({ kind: "schedulePublish", documentId, publishAt: publicationTime(date, time) }))} disabled={disabled} variant="secondary" size="lg" fullWidth />
            {publication.scheduledPublishAt && <Button label="Cancel schedule" onPress={() => void submit(() => ({ kind: "cancelSchedule", documentId }))} disabled={disabled} variant="secondary" size="lg" fullWidth />}
          </>}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}
