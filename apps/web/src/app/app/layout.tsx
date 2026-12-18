import { redirect } from "next/navigation";
import { getSupabaseServer, getSupabaseAdminServer } from "@/lib/supabase-server";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await getSupabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  // `onboarded` is a public column; `banned` is not granted to clients, so the
  // moderation check uses the service-role client (server-only).
  const [{ data: profile }, { data: moderation }] = await Promise.all([
    supabase.from("profiles").select("onboarded").eq("id", user.id).single(),
    getSupabaseAdminServer().from("profiles").select("banned").eq("id", user.id).maybeSingle(),
  ]);

  if (moderation?.banned) {
    redirect("/login?error=account%20banned");
  }
  if (profile && !profile.onboarded) {
    redirect("/onboarding");
  }

  return <AppShell>{children}</AppShell>;
}