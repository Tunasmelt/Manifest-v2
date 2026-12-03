import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { readProfile } from "@manifest/db/profiles";
import { ProfileSchema, type Profile } from "@manifest/types";
import { mobileFirebase } from "./firebase";
import { mobileMediaUrl } from "./storage";
import { mobileNeonEditor, neonEditorPreview } from "./neon-editor";

type ProfileView = Omit<Profile, "displayName" | "avatarUrl"> & {
  display_name: string;
  avatar_url: string | null;
};

function profileView({ displayName, avatarUrl, ...profile }: Profile): ProfileView {
  return { ...profile, display_name: displayName, avatar_url: avatarUrl ? mobileMediaUrl(avatarUrl) : null };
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
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileView | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let stopProfile: (() => void) | undefined;
    try {
      const { auth, db } = mobileFirebase();
      const stopAuth = onAuthStateChanged(auth, (account) => {
        stopProfile?.();
        setProfile(null);
        setUser(account);
        setLoading(false);
        if (!account) return;
        if (neonEditorPreview) {
          let active = true;
          stopProfile = () => { active = false; };
          void mobileNeonEditor({ kind: "profile" }).then(
            (result) => { if (active) setProfile(profileView(result)); },
            (error: unknown) => console.error("Unable to load the Neon preview profile", error),
          );
          return;
        }
        stopProfile = onSnapshot(doc(db, "users", account.uid), (snapshot) => {
          const result = ProfileSchema.safeParse(snapshot.data());
          setProfile(result.success ? profileView(result.data) : null);
        }, (error) => console.error("Unable to subscribe to the Firebase profile", error));
      }, (error) => {
        console.error("Unable to restore Firebase authentication", error);
        setLoading(false);
      });
      return () => {
        stopAuth();
        stopProfile?.();
      };
    } catch (error) {
      console.error("Unable to start Firebase authentication", error);
      setLoading(false);
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const { auth, db } = mobileFirebase();
    const account = auth.currentUser;
    if (!account) return;
    const fresh = await (neonEditorPreview ? mobileNeonEditor({ kind: "profile" }) : readProfile(db, account.uid));
    if (auth.currentUser?.uid === account.uid) setProfile(profileView(fresh));
  }, []);

  return (
    <AuthContext.Provider value={{
      user: user ? { id: user.uid, email: user.email } : null,
      profile,
      loading,
      signOut: () => firebaseSignOut(mobileFirebase().auth),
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
