"use server";

import { currentAccount, firebaseDb } from "@/lib/server/firebase";
import { computeStreaks } from "@manifest/core";
import { listWritingSessions, writingDate } from "../../../../functions/src/sessions";

export async function loadFocusStreak(timeZone: string) {
  const account = await currentAccount();
  if (!account) throw new Error("Sign in to view your writing streak.");
  const today = writingDate(new Date(), timeZone);
  const sessions = await listWritingSessions(firebaseDb(), account.uid);
  return computeStreaks(sessions, today).current;
}
