import { Link } from "expo-router";
import { Text, View } from "react-native";

// The live AuthSession owns the exchange and its in-memory challenge. A cold deep link cannot sign in.
export default function GoogleCallbackScreen() {
  return (
    <View className="flex-1 items-center justify-center gap-5 bg-canvas p-6">
      <Text className="font-sans text-[16px] text-content">Returning to Manifest…</Text>
      <Link href="/(auth)/login" className="min-h-touch py-3 font-sans-medium text-[15px] text-gold-text">
        Return to sign in
      </Link>
    </View>
  );
}
