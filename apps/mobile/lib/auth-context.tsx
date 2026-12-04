import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { ProfileSchema, type Profile } from "@manifest/types";
import { accessToken, currentSession, onSessionChange, signOut as neonSignOut, type SessionUser } from "./neon-auth";
import { mobileMediaUrl } from "./storage";

type ProfileView = Omit<Profile, "displayName" | "avatarUrl"> & {
  display_name: string;
  avatar_url: string | null;
};

function profileView({ displayName, avatarUrl, ...profile }: Profile): ProfileView {
  return { ...profile, display_name: displayName, avatar_url: avatarUrl ? mobileMediaUrl(avatarUrl) : null };
}

/** Calls the profile API (`EXPO_PUBLIC_MANIFEST_API_URL`) with the Neon Auth access token. */
export async function profileRequest(method: "GET" | "PUT", path: string, body?: unknown): Promise<Profile> {
  const apiUrl = process.env.EXPO_PUBLIC_MANIFEST_API_URL;
  if (!apiUrl) throw new Error("The profile API is not configured: set EXPO_PUBLIC_MANIFEST_API_URL.");
  const token = await accessToken();
  if (!token) throw new Error("Sign in again to continue.");
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(apiUrl.replace(/\/+$/, "") + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null) as { data?: unknown; error?: unknown } | null;
  if (!response.ok) {
    const message = typeof payload?.error === "string" ? payload.error : "The profile could not be loaded.";
    throw Object.assign(new Error(message), { status: response.status });
  }
  return ProfileSchema.parse(payload?.data);
}

/** FEAT-006: sends the image file at `uri` as raw bytes to `PUT /v1/me/avatar` with the access token. */
export async function uploadAvatar(uri: string): Promise<Profile> {
  const apiUrl = process.env.EXPO_PUBLIC_MANIFEST_API_URL;
  if (!apiUrl) throw new Error("The profile API is not configured: set EXPO_PUBLIC_MANIFEST_API_URL.");
  const token = await accessToken();
  if (!token) throw new Error("Sign in again to continue.");
  const image = await (await fetch(uri)).blob();
  if (image.size === 0 || image.size > 10 * 1024 * 1024) throw new Error("Choose an image of 10 MB or smaller.");
  const response = await fetch(apiUrl.replace(/\/+$/, "") + "/v1/me/avatar", {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "Content-Type": "application/octet-stream" },
    body: image,
  });
  const payload = await response.json().catch(() => null) as { data?: unknown; error?: unknown } | null;
  if (!response.ok) {
    throw new Error(response.status === 400
      ? "Upload a JPEG, PNG, GIF or WebP image of 10 MB or less."
      : typeof payload?.error === "string" ? payload.error : "Couldn't upload the avatar.");
  }
  return ProfileSchema.parse(payload?.data);
}

type AuthContextValue = {
  user: { id: string; email: string | null } | null;
  profile: ProfileView | null;
  loading: boolean;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [loading, setLoading] = useState(true);
  const userId = useRef<string | null>(null);

  const loadProfile = useCallback(async (id: string) => {
    const fresh = await profileRequest("GET", "/v1/me");
    if (userId.current === id) setProfile(profileView(fresh));
  }, []);

  const adopt = useCallback((account: SessionUser | null) => {
    userId.current = account?.id ?? null;
    setProfile(null);
    setUser(account);
    setLoading(false);
    if (account) {
      loadProfile(account.id).catch((error: unknown) => console.error("Unable to load the profile", error));
    }
  }, [loadProfile]);

  useEffect(() => {
    let active = true;
    const stop = onSessionChange((account) => { if (active) adopt(account); });
    currentSession().then(
      (account) => { if (active) adopt(account); },
      (error: unknown) => {
        console.error("Unable to restore the Neon Auth session", error);
        if (active) setLoading(false);
      },
    );
    return () => {
      active = false;
      stop();
    };
  }, [adopt]);

  const refreshProfile = useCallback(async () => {
    const id = userId.current;
    if (id) await loadProfile(id);
  }, [loadProfile]);

  return (
    <AuthContext.Provider value={{
      user: user ? { id: user.id, email: user.email } : null,
      profile,
      loading,
      signOut: neonSignOut,
      refreshProfile,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth requires AuthProvider.");
  return context;
}
