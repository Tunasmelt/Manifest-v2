import { Tabs } from "expo-router";
import { Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fonts, palette } from "@manifest/config/tokens";

const ui = palette.dark;

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: ui.bg },
        tabBarStyle: {
          backgroundColor: ui.surface,
          borderTopColor: ui.border,
          height: 60 + insets.bottom,
          paddingTop: 6,
          paddingBottom: Math.max(insets.bottom, 8),
        },
        tabBarActiveTintColor: ui.accent,
        // DESIGN.md's #5C5648 measured 2.58:1; tab labels use muted text (4.5:1+).
        tabBarInactiveTintColor: ui.textMuted,
        tabBarLabelStyle: { fontFamily: fonts.sansMedium, fontSize: 11, letterSpacing: 0.2 },
      }}
    >
      <Tabs.Screen name="home/index" options={{ title: "Home", tabBarIcon: ({ color }) => <TabIcon glyph="⌂" color={color} /> }} />
      <Tabs.Screen name="explore/index" options={{ title: "Explore", tabBarIcon: ({ color }) => <TabIcon glyph="◎" color={color} /> }} />
      <Tabs.Screen name="create/index" options={{ title: "Write", tabBarIcon: ({ color }) => <TabIcon glyph="✦" color={color} /> }} />
      <Tabs.Screen name="library/index" options={{ title: "Library", tabBarIcon: ({ color }) => <TabIcon glyph="▤" color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color }) => <TabIcon glyph="◉" color={color} /> }} />
    </Tabs>
  );
}

function TabIcon({ glyph, color }: { glyph: string; color: string }) {
  return <Text style={{ fontSize: 19, color }}>{glyph}</Text>;
}
