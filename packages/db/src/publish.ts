import { httpsCallable, type Functions } from "firebase/functions";
import type { ContentState } from "@manifest/types";
import { DbError } from "./errors";

export interface Publication {
  contentState: ContentState;
  draftToken: string | null;
  scheduledPublishAt: string | null;
  publishedAt: string | null;
}

export async function sendPublicationTransition(functions: Functions, documentId: string, nextState: ContentState): Promise<Publication> {
  try {
    const callable = httpsCallable<{ documentId: string; nextState: ContentState }, Publication>(functions, "changePublication");
    return (await callable({ documentId, nextState })).data;
  } catch (error) {
    throw DbError.from(error);
  }
}
