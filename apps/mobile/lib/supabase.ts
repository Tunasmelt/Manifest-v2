import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import type { Database } from "@manifest/db/types";

const CHUNK_SIZE = 1984; // SecureStore max value size

// SecureStore has a 2 KB limit — chunk large tokens
const largeItemAdapter = {
  async getItem(key: string) {
    const chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
    if (!chunkCount) return SecureStore.getItemAsync(key);

    const count = parseInt(chunkCount, 10);
    const chunks = await Promise.all(
      Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(`${key}_${i}`))
    );
    return chunks.join("");
  },

  async setItem(key: string, value: string) {
    if (value.length <= CHUNK_SIZE) {
      await SecureStore.setItemAsync(key, value);
      return;
    }

    const chunks = [];
    for (let i = 0; i < value.length; i += CHUNK_SIZE) {
      chunks.push(value.slice(i, i + CHUNK_SIZE));
    }

    await SecureStore.setItemAsync(`${key}_chunks`, String(chunks.length));
    await Promise.all(
      chunks.map((chunk, i) => SecureStore.setItemAsync(`${key}_${i}`, chunk))
    );
  },

  async removeItem(key: string) {
    const chunkCount = await SecureStore.getItemAsync(`${key}_chunks`);
    if (chunkCount) {
      const count = parseInt(chunkCount, 10);
      await Promise.all([
        SecureStore.deleteItemAsync(`${key}_chunks`),
        ...Array.from({ length: count }, (_, i) =>
          SecureStore.deleteItemAsync(`${key}_${i}`)
        ),
      ]);
    } else {
      await SecureStore.deleteItemAsync(key);
    }
  },
};

export const supabase = createClient<Database>(
  process.env["EXPO_PUBLIC_SUPABASE_URL"]!,
  process.env["EXPO_PUBLIC_SUPABASE_ANON_KEY"]!,
  {
    auth: {
      storage: largeItemAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
