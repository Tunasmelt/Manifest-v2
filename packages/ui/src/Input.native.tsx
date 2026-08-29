import { View, TextInput, Text } from "react-native";
import type { InputProps } from "./Input";

export function Input({
  value,
  onChange,
  placeholder,
  label,
  error,
  type = "text",
  disabled = false,
}: InputProps) {
  return (
    <View className="gap-1.5">
      {label && (
        <Text className="text-sm font-medium text-ink">{label}</Text>
      )}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor="#6B6B6B99"
        secureTextEntry={type === "password"}
        keyboardType={type === "email" ? "email-address" : "default"}
        autoCapitalize={type === "email" || type === "password" ? "none" : "sentences"}
        editable={!disabled}
        className={[
          "w-full rounded-xl border px-3.5 py-3 text-base text-ink bg-paper",
          error ? "border-error" : "border-border",
          disabled ? "opacity-40" : "",
        ].join(" ")}
      />
      {error && (
        <Text className="text-xs text-error">{error}</Text>
      )}
    </View>
  );
}
