import { Platform } from "react-native";
import type { PurchasesPackage } from "react-native-purchases";

// Achat intégré Apple (règle 3.1.1 de l'App Store), via RevenueCat. Sur iPhone seulement : Android garde le
// renvoi vers le site. L'identifiant RevenueCat est celui du coach titulaire ; le serveur relit ensuite
// l'abonnement chez RevenueCat (POST /api/billing/app-store/sync), il ne croit jamais l'appli.

// Clé publique du SDK RevenueCat pour iOS (appl_…) : publique par nature, embarquée dans l'appli.
const iosApiKey = process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? "";

export function inAppPurchaseAvailable(): boolean {
  return Platform.OS === "ios" && iosApiKey.length > 0;
}

type PurchasesModule = typeof import("react-native-purchases").default;

let configuredFor: string | null = null;

async function purchases(coachId: string): Promise<PurchasesModule> {
  const { default: Purchases } = await import("react-native-purchases");
  if (configuredFor === null) {
    Purchases.configure({ apiKey: iosApiKey, appUserID: coachId });
    configuredFor = coachId;
  } else if (configuredFor !== coachId) {
    await Purchases.logIn(coachId);
    configuredFor = coachId;
  }
  return Purchases;
}

export interface CoachPlan {
  package: PurchasesPackage;
  period: "monthly" | "season";
  price: string;
}

// Formules en vente : l'offre courante de RevenueCat (mensuelle et à la saison, c'est-à-dire annuelle).
export async function coachPlans(coachId: string): Promise<CoachPlan[]> {
  const Purchases = await purchases(coachId);
  const offerings = await Purchases.getOfferings();
  const packages = offerings.current?.availablePackages ?? [];
  return packages
    .map((item): CoachPlan | null => {
      if (item.packageType === "MONTHLY") return { package: item, period: "monthly", price: item.product.priceString };
      if (item.packageType === "ANNUAL") return { package: item, period: "season", price: item.product.priceString };
      return null;
    })
    .filter((plan): plan is CoachPlan => plan !== null)
    .sort((a, b) => (a.period === b.period ? 0 : a.period === "monthly" ? -1 : 1));
}

export type PurchaseOutcome = "purchased" | "cancelled";

export async function buyPlan(coachId: string, plan: CoachPlan): Promise<PurchaseOutcome> {
  const Purchases = await purchases(coachId);
  try {
    await Purchases.purchasePackage(plan.package);
    return "purchased";
  } catch (error) {
    if ((error as { userCancelled?: boolean | null }).userCancelled) return "cancelled";
    throw error;
  }
}

export async function restorePurchases(coachId: string): Promise<void> {
  const Purchases = await purchases(coachId);
  await Purchases.restorePurchases();
}

export async function manageSubscriptions(coachId: string): Promise<void> {
  const Purchases = await purchases(coachId);
  await Purchases.showManageSubscriptions();
}

// Code promo (code d'offre Apple) : la fenêtre d'Apple s'ouvre par-dessus l'appli. Le code validé arrive plus
// tard, en transaction StoreKit ; `onStoreSubscription` prévient alors l'écran pour qu'il resynchronise.
export async function redeemOfferCode(coachId: string): Promise<void> {
  const Purchases = await purchases(coachId);
  await Purchases.presentCodeRedemptionSheet();
}

export async function onStoreSubscription(coachId: string, listener: () => void): Promise<() => void> {
  const Purchases = await purchases(coachId);
  const handler = (info: { entitlements: { active: Record<string, unknown> } }) => {
    if (Object.keys(info.entitlements.active).length > 0) listener();
  };
  Purchases.addCustomerInfoUpdateListener(handler);
  return () => {
    Purchases.removeCustomerInfoUpdateListener(handler);
  };
}
