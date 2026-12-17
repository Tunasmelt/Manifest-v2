import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Modal, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { fonts, palette } from "@manifest/config/tokens";
import { DbError } from "@manifest/db";
import { Button, SegmentedControl, TextField } from "@manifest/ui";
import { mobileNeonEditor } from "@/lib/neon-editor";
import { copyMobileDraftLink, createMobileSharingController, mobileDraftLink, type Collaborator, type CollaboratorRole } from "@/lib/sharing";

const ui = palette.dark;

export function SharingSheet({ visible, documentId, uid, flush, onClose }: {
  visible: boolean; documentId: string; uid: string; flush(): Promise<boolean>; onClose(): void;
}) {
  const [controller] = useState(() => createMobileSharingController(documentId, mobileNeonEditor));
  const [snapshot, setSnapshot] = useState(() => controller.snapshot());
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<string>();
  const [linkNotice, setLinkNotice] = useState<string>();
  const [messageSource, setMessageSource] = useState<"controller" | "link">("controller");
  const locked = useRef(false);
  const mounted = useRef(true);
  const busy = snapshot.busy || linkBusy;
  const disabled = busy || snapshot.status !== "ready";

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const run = useCallback(async (action: () => Promise<boolean>) => {
    if (locked.current || controller.snapshot().busy) return;
    locked.current = true;
    setMessageSource("controller");
    setLinkError(undefined); setLinkNotice(undefined);
    const pending = action();
    setSnapshot(controller.snapshot());
    try { await pending; }
    finally { locked.current = false; if (mounted.current) setSnapshot(controller.snapshot()); }
  }, [controller]);

  useEffect(() => {
    let current = true;
    if (visible) void Promise.resolve().then(() => { if (current) void run(() => controller.load()); });
    return () => { current = false; };
  }, [visible, controller, run]);

  async function linkAction(copy: boolean) {
    if (locked.current || controller.snapshot().busy) return;
    locked.current = true;
    setMessageSource("link"); setLinkError(undefined); setLinkNotice(undefined); setLinkBusy(true);
    const options = { flush, open: () => mobileNeonEditor({ kind: "open", documentId }) };
    try {
      const origin = process.env.EXPO_PUBLIC_AUTH_ORIGIN ?? "";
      if (copy) await copyMobileDraftLink(documentId, uid, origin, { ...options, copy: url => Clipboard.setStringAsync(url) });
      else await Linking.openURL(await mobileDraftLink(documentId, uid, origin, options));
      if (mounted.current) setLinkNotice(copy ? "Draft link copied." : "Draft link opened.");
    } catch (failure) {
      if (mounted.current) setLinkError(failure instanceof DbError ? failure.message : `Couldn't ${copy ? "copy" : "open"} the draft link. Your writing is kept. Try again.`);
    } finally { locked.current = false; if (mounted.current) setLinkBusy(false); }
  }

  function editRole(person: Collaborator) {
    if (locked.current || controller.snapshot().busy) return;
    controller.setUsername(person.username); controller.setRole(person.role); setSnapshot(controller.snapshot());
  }
  function confirmRevoke(person: Collaborator) {
    if (locked.current || controller.snapshot().busy) return;
    Alert.alert("Revoke collaborator access?", `Remove ${person.username}'s access to this document?`, [
      { text: "Keep access", style: "cancel" },
      { text: "Revoke access", style: "destructive", onPress: () => void run(() => controller.revoke(person.uid)) },
    ]);
  }

  const error = messageSource === "link" ? linkError : snapshot.error;
  const notice = messageSource === "link" ? linkNotice : snapshot.notice;
  return <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => { if (!locked.current) onClose(); }}>
    <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
      <View style={{ padding: 20, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 24 }}>Sharing</Text>
        <Button label="Done" accessibilityHint="Close sharing controls" disabled={busy} variant="ghost" onPress={() => { if (!locked.current) onClose(); }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
        <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Anyone holding a draft link can read while this document is a draft. Pending writing is saved before copying or opening.</Text>
        <Button label="Copy draft link" disabled={disabled} variant="secondary" fullWidth onPress={() => void linkAction(true)} />
        <Button label="Open draft link" disabled={disabled} variant="secondary" fullWidth onPress={() => void linkAction(false)} />
        <Text accessibilityRole="header" style={{ color: ui.text, fontFamily: fonts.display, fontSize: 21 }}>Collaborators</Text>
        {snapshot.status === "loading" && <Text accessibilityLiveRegion="polite" style={{ color: ui.textMuted }}>Loading collaborators…</Text>}
        {busy && <Text accessibilityLiveRegion="polite" style={{ color: ui.accent }}>Checking sharing…</Text>}
        {error && <Text accessibilityRole="alert" style={{ color: ui.text, fontFamily: fonts.sans }}>{error}</Text>}
        {notice && <Text accessibilityLiveRegion="polite" style={{ color: ui.accent, fontFamily: fonts.sans }}>{notice}</Text>}
        {snapshot.status === "error" && <Button label="Retry collaborators" disabled={busy} variant="secondary" onPress={() => void run(() => controller.load())} />}
        <TextField label="Username" accessibilityLabel="Collaborator username" placeholder="username" value={snapshot.username} editable={!disabled}
          autoCapitalize="none" autoCorrect={false} onChangeText={value => { if (!locked.current) { controller.setUsername(value); setSnapshot(controller.snapshot()); } }} />
        <SegmentedControl accessibilityLabel="Collaborator role" value={snapshot.role} disabled={disabled}
          options={[{ value: "viewer", label: "Viewer" }, { value: "commenter", label: "Commenter" }, { value: "editor", label: "Editor" }]}
          onChange={value => { if (!locked.current) { controller.setRole(value as CollaboratorRole); setSnapshot(controller.snapshot()); } }} />
        <Text style={{ color: ui.textMuted, fontFamily: fonts.sans }}>Editors can change writing. Only you can publish or manage access. Comments remain available on public documents.</Text>
        <Button label="Save collaborator" disabled={disabled || !snapshot.username.trim()} fullWidth onPress={() => void run(() => controller.invite())} />
        {snapshot.status === "ready" && !snapshot.collaborators.length && <Text style={{ color: ui.textMuted }}>No collaborators yet.</Text>}
        {snapshot.status === "error" && snapshot.collaborators.length > 0 && <Text style={{ color: ui.textMuted }}>Previously loaded collaborators; retry to check current access.</Text>}
        {snapshot.collaborators.map(person => <View key={person.uid} style={{ borderTopWidth: 1, borderColor: ui.border, paddingTop: 16, gap: 8 }}>
          <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>{person.username} · {person.role}</Text>
          <Button label={`Change role for ${person.username}`} variant="secondary" disabled={disabled} onPress={() => editRole(person)} />
          <Button label={`Revoke ${person.username}`} variant="danger" disabled={disabled} onPress={() => confirmRevoke(person)} />
        </View>)}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
