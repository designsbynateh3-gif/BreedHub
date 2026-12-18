import { getAuthenticatedContext, requireBreeder, requireAmbassador, requireAdmin } from "@/lib/server-auth";
import SectionsRouter from "@/components/sections";

export const dynamic = "force-dynamic";

const ROLE_GATED: Record<string, "breeder" | "ambassador" | "admin"> = {
  "breeder-center": "breeder",
  "ambassador-center": "ambassador",
  "admin-center": "admin",
};

export default async function AppSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const ctx = await getAuthenticatedContext();

  const gate = ROLE_GATED[section];
  if (gate === "breeder") await requireBreeder(ctx);
  if (gate === "ambassador") await requireAmbassador(ctx);
  if (gate === "admin") await requireAdmin(ctx);

  return <SectionsRouter section={section} />;
}