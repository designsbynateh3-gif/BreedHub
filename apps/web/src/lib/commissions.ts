import "server-only";
import { getSupabaseAdminServer } from "./supabase-server";
import { AMBASSADOR_COMMISSION_RATE } from "@breedhub/shared";

export interface CommissionInput {
  referralId: string;
  ambassadorId: string;
  customerId: string;
  subscriptionId: string;
  grossAmountCents: number;
  currency: string;
  accountingPeriod: string;
}

/**
 * Server-side commission ledger.
 *
 * The commission is computed from QUALIFYING revenue, not the raw Stripe amount.
 * Qualifying amount = gross minus configured deductions (fees, refunds, disputes,
 * taxes). The rules live in platform_settings so Nate can configure what counts
 * without code changes. The result is stored as an auditable record; Juvie can
 * read it, never modify it.
 */
export async function createCommissionRecord(input: CommissionInput) {
  const admin = getSupabaseAdminServer();

  const { data: settings } = await admin
    .from("platform_settings")
    .select("value")
    .eq("key", "commission_config")
    .single();

  const config = (settings?.value as { deduction_percent?: number } | null) ?? {};
  const deductionPercent = config.deduction_percent ?? 0.02; // default 2% levy (fees/refunds) — configurable

  const deductionsCents = Math.round(input.grossAmountCents * deductionPercent);
  const qualifyingAmountCents = input.grossAmountCents - deductionsCents;
  const commissionAmountCents = Math.round(qualifyingAmountCents * AMBASSADOR_COMMISSION_RATE);

  const [existing] = (
    await admin.from("ambassador_commissions").select("id").eq("subscription_id", input.subscriptionId)
  ).data ?? [];

  if (existing) return existing;

  const { data, error } = await admin
    .from("ambassador_commissions")
    .insert({
      ambassador_id: input.ambassadorId,
      referral_id: input.referralId,
      subscription_id: input.subscriptionId,
      customer_id: input.customerId,
      gross_amount_cents: input.grossAmountCents,
      qualifying_amount_cents: qualifyingAmountCents,
      deductions_cents: deductionsCents,
      commission_percent: AMBASSADOR_COMMISSION_RATE,
      commission_amount_cents: commissionAmountCents,
      currency: input.currency,
      accounting_period: input.accountingPeriod,
      status: "pending",
    })
    .select("*")
    .single();

  if (error) {
    console.error("commission insert failed", error.message);
    return null;
  }
  return data;
}