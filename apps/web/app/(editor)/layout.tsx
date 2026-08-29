import { redirect } from "next/navigation";
import { getUser } from "@/lib/supabase/server";

/**
 * Standalone layout for the canvas editor.
 * Auth-guards without rendering AppNav — the EditorShell provides its own chrome.
 */
export default async function EditorGroupLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");
  return <>{children}</>;
}
