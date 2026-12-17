import { DbError } from "@manifest/db";
import type { NeonEditorCommand, NeonPublication } from "@manifest/db/neon-editor";

export type { NeonPublication } from "@manifest/db/neon-editor";
export type MobilePublicationCommand = Extract<NeonEditorCommand, { kind: "publication" | "schedulePublish" | "cancelSchedule" }>;

export async function changeMobilePublication(
  command: MobilePublicationCommand,
  options: { flush(): Promise<boolean>; send(command: MobilePublicationCommand): Promise<NeonPublication> },
): Promise<NeonPublication> {
  if (!await options.flush()) throw new DbError("Save your pending writing before changing publication. Your draft is kept on this device.", "conflict");
  return options.send(command);
}

export function publicationTime(date: string, time: string, now = Date.now()): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) {
    throw new DbError("Enter a date as YYYY-MM-DD and time as HH:mm.", "invalid");
  }
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const [hour, minute] = time.split(":").map(Number) as [number, number];
  const at = new Date(year, month - 1, day, hour, minute);
  if (at.getFullYear() !== year || at.getMonth() !== month - 1 || at.getDate() !== day
    || at.getHours() !== hour || at.getMinutes() !== minute) {
    throw new DbError("Choose a valid local date and time. This time may be skipped by a clock change.", "invalid");
  }
  if (!Number.isFinite(now) || at.getTime() <= now) throw new DbError("Pick a time in the future.", "invalid");
  return at.toISOString();
}
