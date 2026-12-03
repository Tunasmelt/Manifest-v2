import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { Platform } from "react-native";
import { authFailureMessage, mobileFirebase } from "./firebase";

export async function signInWithGoogle(): Promise<{ error?: string }> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  if (!webClientId || (Platform.OS === "ios" && !iosClientId)) {
    return { error: "Google sign-in is unavailable in this build." };
  }
  try {
    const { GoogleSignin, isSuccessResponse } = await import("@react-native-google-signin/google-signin");
    GoogleSignin.configure({ webClientId, ...(iosClientId && { iosClientId }) });
    if (Platform.OS === "android") await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return {};
    if (!response.data.idToken) return { error: "Google did not return a sign-in token." };
    await signInWithCredential(mobileFirebase().auth, GoogleAuthProvider.credential(response.data.idToken));
    return {};
  } catch (error) {
    return { error: authFailureMessage(error, "Google sign-in failed. Verify this development build is configured.") };
  }
}
