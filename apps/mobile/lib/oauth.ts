import * as WebBrowser from "expo-web-browser";
import * as AuthSession from "expo-auth-session";
import { supabase } from "./supabase";

// Required once per app load so the in-progress auth session resolves when
// the OAuth browser redirects back into the app via the `manifest://` scheme.
WebBrowser.maybeCompleteAuthSession();

type OAuthResult = { error?: string };

/**
 * Google sign-in via Supabase's OAuth flow, mirroring the web implementation
 * (apps/web/lib/actions/auth.ts: signInWithGoogle). Expo has no server-side
 * redirect handler, so the flow is: ask Supabase for the provider auth URL,
 * open it in an in-app browser, then read the returned tokens off the
 * `manifest://` redirect and hand them to the client directly.
 */
export async function signInWithGoogle(): Promise<OAuthResult> {
  const redirectTo = AuthSession.makeRedirectUri({ scheme: "manifest" });

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo,
      skipBrowserRedirect: true, // we drive the browser ourselves below
    },
  });

  if (error) return { error: error.message };
  if (!data.url) return { error: "No sign-in URL returned." };

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

  if (result.type === "cancel" || result.type === "dismiss") {
    return {}; // user backed out — not an error
  }
  if (result.type !== "success" || !result.url) {
    return { error: "Google sign-in failed." };
  }

  const { accessToken, refreshToken, errorDescription } = parseAuthTokens(result.url);
  if (errorDescription) return { error: errorDescription };
  if (!accessToken || !refreshToken) return { error: "No session returned from Google." };

  const { error: setSessionError } = await supabase.auth.setSession({
    access_token:  accessToken,
    refresh_token: refreshToken,
  });
  if (setSessionError) return { error: setSessionError.message };

  return {};
}

// Supabase returns tokens in the URL fragment (`#access_token=...&refresh_token=...`),
// not as query params, so this can't rely on a standard URL/URLSearchParams parse.
function parseAuthTokens(url: string): {
  accessToken: string | undefined;
  refreshToken: string | undefined;
  errorDescription: string | undefined;
} {
  const fragment = url.split("#")[1] ?? url.split("?")[1] ?? "";
  const params = new URLSearchParams(fragment);
  return {
    accessToken:      params.get("access_token")      ?? undefined,
    refreshToken:      params.get("refresh_token")     ?? undefined,
    errorDescription: params.get("error_description") ?? params.get("error") ?? undefined,
  };
}
