import { Image, Text, View } from "react-native";
import { fonts } from "@manifest/config/tokens";
import { ui } from "./theme";

export type AvatarProps = {
  name: string;
  uri?: string | null;
  size?: number;
  /** Gold ring, e.g. for the signed-in user. */
  ring?: boolean;
};

function initials(name: string): string {
  const parts = name.trim().replace(/^@/, "").split(/[\s_.-]+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "";
  return (first + second).toUpperCase();
}

export function Avatar({ name, uri, size = 40, ring = false }: AvatarProps) {
  const frame = {
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: ring ? 2 : 1,
    borderColor: ring ? ui.accent : ui.border,
    backgroundColor: ui.surfaceRaised,
    overflow: "hidden" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  };
  return (
    <View style={frame} accessibilityRole="image" accessibilityLabel={name}>
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} />
      ) : (
        <Text style={{ fontFamily: fonts.display, fontSize: size * 0.4, color: ui.accentText }}>{initials(name)}</Text>
      )}
    </View>
  );
}
