import type { Profile, UserEntitlement, Subscription } from "./types";
import type { Role } from "./constants";
import { ROLE_RANK, ROLE_LABELS } from "./constants";

export interface EntitlementState {
  role: Role;
  hasBuyer: boolean;
  hasBreeder: boolean;
  hasAmbassador: boolean;
  hasAdmin: boolean;
  subscriptionActive: boolean;
  promoActive: boolean;
  promoExpiresAt: string | null;
}

const DEFAULT_ENTITLEMENT: EntitlementState = {
  role: "buyer",
  hasBuyer: true,
  hasBreeder: false,
  hasAmbassador: false,
  hasAdmin: false,
  subscriptionActive: false,
  promoActive: false,
  promoExpiresAt: null,
};

export function computeEntitlement(
  profile: Profile | null | undefined,
  entitlement: UserEntitlement | null | undefined,
  subscription: Subscription | null | undefined,
): EntitlementState {
  if (!profile) return DEFAULT_ENTITLEMENT;

  let hasBreeder =
    profile.role === "breeder" || (entitlement?.permanent_breeder ?? false);
  let hasAmbassador =
    profile.role === "ambassador" || (entitlement?.permanent_ambassador ?? false);
  let hasAdmin =
    profile.role === "admin" || (entitlement?.permanent_admin ?? false);

  const subscriptionActive =
    !!subscription &&
    (subscription.status === "active" || subscription.status === "trialing") &&
    subscription.current_period_end !== null &&
    new Date(subscription.current_period_end).getTime() > Date.now();

  if (subscriptionActive) hasBreeder = true;

  const promoActive =
    !!entitlement?.promotional_until && new Date(entitlement.promotional_until).getTime() > Date.now();
  if (promoActive) hasBreeder = true;

  if (hasAdmin) hasBreeder = true;
  if (hasAmbassador) hasBreeder = true;

  const roles: Role[] = [];
  roles.push("buyer");
  if (hasBreeder) roles.push("breeder");
  if (hasAmbassador) roles.push("ambassador");
  if (hasAdmin) roles.push("admin");

  let role: Role = "buyer";
  for (const r of roles) {
    if (ROLE_RANK[r] > ROLE_RANK[role]) role = r;
  }

  return {
    role,
    hasBuyer: true,
    hasBreeder,
    hasAmbassador,
    hasAdmin,
    subscriptionActive,
    promoActive,
    promoExpiresAt: entitlement?.promotional_until ?? null,
  };
}

export function roleLabel(role: Role): string {
  return ROLE_LABELS[role] ?? role;
}

export function hasMinimumRole(state: EntitlementState, required: Role): boolean {
  return ROLE_RANK[state.role] >= ROLE_RANK[required];
}

export function canAccessBreederFeatures(state: EntitlementState): boolean {
  return state.hasBreeder || state.hasAdmin;
}

export function canAccessAmbassadorFeatures(state: EntitlementState): boolean {
  return state.hasAmbassador || state.hasAdmin;
}

export function canAccessAdminFeatures(state: EntitlementState): boolean {
  return state.hasAdmin;
}

export function showBreederNav(state: EntitlementState): boolean {
  return state.hasBreeder;
}

export function showAmbassadorNav(state: EntitlementState): boolean {
  return state.hasAmbassador;
}

export function showAdminNav(state: EntitlementState): boolean {
  return state.hasAdmin;
}

export function showBuyerNav(state: EntitlementState): boolean {
  return state.role === "buyer";
}