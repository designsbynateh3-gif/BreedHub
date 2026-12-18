import "server-only";
import { getSupabaseAdminServer } from "./supabase-server";

export async function recordAnalytics(params: {
  event: string;
  userId?: string | null;
  sessionId?: string | null;
  meta?: Record<string, unknown> | null;
}) {
  const admin = getSupabaseAdminServer();
  try {
    await admin.from("analytics_events").insert({
      event: params.event,
      user_id: params.userId ?? null,
      session_id: params.sessionId ?? null,
      meta: (params.meta as never) ?? null,
    });
  } catch (e) {
    console.error("analytics failure", (e as Error).message);
  }
}

export async function logAdminAudit(params: {
  adminId: string;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  diff?: Record<string, unknown> | null;
  meta?: Record<string, unknown> | null;
}) {
  const admin = getSupabaseAdminServer();
  await admin.from("admin_audit_logs").insert({
    admin_id: params.adminId,
    action: params.action,
    target_type: params.targetType ?? null,
    target_id: params.targetId ?? null,
    diff: (params.diff as never) ?? null,
    meta: (params.meta as never) ?? null,
  });
}