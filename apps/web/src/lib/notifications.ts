import "server-only";
import { getSupabaseAdminServer } from "./supabase-server";
import type { NotificationType } from "@breedhub/shared";

export async function createNotification(params: {
  userId: string;
  type: NotificationType;
  title: string;
  body?: string | null;
  link?: string | null;
  actorId?: string | null;
  data?: Record<string, unknown> | null;
}) {
  const admin = getSupabaseAdminServer();
  const { data, error } = await admin
    .from("notifications")
    .insert({
      user_id: params.userId,
      type: params.type,
      actor_id: params.actorId ?? null,
      title: params.title,
      body: params.body ?? null,
      link: params.link ?? null,
      data: (params.data as never) ?? null,
      read: false,
    })
    .select("id")
    .single();
  if (error) console.error("notification insert failed", error.message);
  return data;
}