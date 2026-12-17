import { useState } from "react";
import { Modal, View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { CanvasBlock } from "@manifest/types";
import { fonts, palette } from "@manifest/config/tokens";
import { canvasBlockText, type CanvasPatch } from "@/lib/canvas-editor";

type EditableBlock = Exclude<CanvasBlock, { type: "image" }>;
const ui = palette.dark;
const colours = ["gold", "ember", "sage", "stone"] as const;

export function CanvasBlockSheet({ block, saveStatus, error, onChange, onClose }: {
  block: EditableBlock; saveStatus: string; error: string | undefined; onChange(patch: CanvasPatch): void; onClose(): void;
}) {
  const [text, setText] = useState(() => canvasBlockText(block));
  const [attribution, setAttribution] = useState(block.type === "quote" ? block.attribution ?? "" : "");
  const [colour, setColour] = useState(block.type === "highlight" ? block.color ?? "gold" : "gold");
  return (
    <Modal visible animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaView style={{ flex: 1, backgroundColor: ui.bg }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 20 }}>
            <Text style={{ fontFamily: fonts.display, fontSize: 23, color: ui.text }}>Edit {block.type} block</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Done editing block" onPress={onClose} style={{ minHeight: 44, minWidth: 60, justifyContent: "center", alignItems: "flex-end" }}>
              <Text style={{ color: ui.accent, fontFamily: fonts.sansMedium }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 16 }}>
            <Text style={{ color: ui.textMuted, fontFamily: fonts.sans, lineHeight: 21 }}>
              Changing this block&apos;s text replaces its text formatting. Other blocks and positioning stay unchanged. Changes are kept as you type.
            </Text>
            <Text accessibilityLiveRegion="polite" style={{ color: ui.accent, fontFamily: fonts.mono, fontSize: 12 }}>{saveStatus}</Text>
            {error && <Text accessibilityRole="alert" style={{ color: ui.text, fontFamily: fonts.sans }}>{error}</Text>}
            <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Block text</Text>
            <TextInput accessibilityLabel="Block text" value={text} onChangeText={value => { setText(value); onChange({ text: value }); }} multiline textAlignVertical="top"
              selectionColor={ui.accent} style={{ minHeight: 180, padding: 14, borderWidth: 1, borderColor: ui.border, borderRadius: 12, color: ui.text, fontFamily: fonts.serif, fontSize: 18, lineHeight: 28 }} />
            {block.type === "quote" && <>
              <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Attribution</Text>
              <TextInput accessibilityLabel="Quote attribution" value={attribution} onChangeText={value => { setAttribution(value); onChange({ attribution: value }); }}
                selectionColor={ui.accent} style={{ minHeight: 48, padding: 14, borderWidth: 1, borderColor: ui.border, borderRadius: 12, color: ui.text, fontFamily: fonts.sans }} />
            </>}
            {block.type === "highlight" && <>
              <Text style={{ color: ui.text, fontFamily: fonts.sansMedium }}>Highlight block colour</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {colours.map(value => <Pressable key={value} accessibilityRole="button" accessibilityLabel={`${value} highlight block`} accessibilityState={{ selected: colour === value }}
                  onPress={() => { setColour(value); onChange({ color: value }); }} style={{ minHeight: 44, paddingHorizontal: 16, justifyContent: "center", borderWidth: 1, borderRadius: 10, borderColor: colour === value ? ui.accent : ui.border, backgroundColor: colour === value ? ui.accent : ui.surface }}>
                  <Text style={{ color: colour === value ? ui.bg : ui.text, fontFamily: fonts.sansMedium }}>{value}</Text>
                </Pressable>)}
              </View>
            </>}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}
