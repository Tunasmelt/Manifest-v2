import { httpsCallable, type Functions } from "firebase/functions";
import { DbError } from "./errors";

export async function sendAvatarUpload(functions: Functions, base64: string): Promise<{ url: string }> {
  try {
    return (await httpsCallable<{ base64: string }, { url: string }>(functions, "setProfileAvatar")({ base64 })).data;
  } catch (error) {
    throw DbError.from(error);
  }
}
