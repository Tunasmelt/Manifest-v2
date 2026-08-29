/**
 * Ambient declaration for Expo's process.env injection.
 * Metro bundler replaces EXPO_PUBLIC_* vars at build time;
 * this gives TypeScript the correct type without pulling in @types/node.
 */
declare const process: {
  env: {
    [key: string]: string | undefined;
    EXPO_PUBLIC_SUPABASE_URL:      string;
    EXPO_PUBLIC_SUPABASE_ANON_KEY: string;
  };
};
