import { Tabs } from "expo-router";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          backgroundColor: "#14110F",
          borderTopColor: "#332C25",
          paddingBottom: 4,
        },
        tabBarActiveTintColor: "#D4A24C",
        tabBarInactiveTintColor: "#5C5648",
        tabBarLabelStyle: { fontSize: 11, marginTop: -2 },
      }}
    >
      <Tabs.Screen name="home/index" options={{ title: "Home", tabBarIcon: ({ color }) => <TabIcon name="home" color={color} /> }} />
      <Tabs.Screen name="explore/index" options={{ title: "Explore", tabBarIcon: ({ color }) => <TabIcon name="explore" color={color} /> }} />
      <Tabs.Screen name="create/index" options={{ title: "Create", tabBarIcon: ({ color }) => <TabIcon name="create" color={color} /> }} />
      <Tabs.Screen name="library/index" options={{ title: "Library", tabBarIcon: ({ color }) => <TabIcon name="library" color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: ({ color }) => <TabIcon name="profile" color={color} /> }} />
    </Tabs>
  );
}

// Minimal inline SVG icons via Text — replace with a proper icon library (e.g. lucide-react-native) in a later milestone
function TabIcon({ name, color }: { name: string; color: string }) {
  const icons: Record<string, string> = {
    home: "⌂",
    explore: "◎",
    create: "✦",
    library: "▤",
    profile: "◉",
  };

  const { Text } = require("react-native");
  return <Text style={{ fontSize: 18, color }}>{icons[name] ?? "•"}</Text>;
}
