import type { AuthContextValue } from "./auth-context";

export type BillingAccess = { state: "subscribed"; status?: string } | { state: "trial"; daysLeft: number } | { state: "expired" };

export interface BillingState {
  enforced: boolean;
  // Seul le coach titulaire prend ou gère l'abonnement ; un adjoint ne voit que l'état.
  canManage: boolean;
  everSubscribed: boolean;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  access: BillingAccess;
  // Où l'abonnement en cours a été pris : sur le site (Stripe) ou dans l'appli iPhone (App Store).
  store: "stripe" | "app_store" | null;
}

export async function fetchBilling(apiRequest: AuthContextValue["apiRequest"]): Promise<BillingState | null> {
  const response = await apiRequest("/api/billing");
  const body = response?.ok ? await response.json().catch(() => null) : null;
  return body?.billing ?? null;
}

// Après un achat dans l'appli : le serveur relit l'abonnement chez RevenueCat et renvoie l'état à jour.
export async function syncAppStoreBilling(apiRequest: AuthContextValue["apiRequest"]): Promise<BillingState | null> {
  const response = await apiRequest("/api/billing/app-store/sync", { method: "POST" });
  const body = response?.ok ? await response.json().catch(() => null) : null;
  const billing: BillingState | null = body?.billing ?? null;
  if (billing) notifyBillingChanged(billing);
  return billing;
}

// Prévient les écrans qui affichent l'abonnement (blocage de fin d'essai, profil) qu'il vient de changer.
const listeners = new Set<(billing: BillingState) => void>();

export function onBillingChanged(listener: (billing: BillingState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyBillingChanged(billing: BillingState): void {
  for (const listener of listeners) listener(billing);
}
