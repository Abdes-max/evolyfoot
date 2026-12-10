import { createAppStoreSyncHandler, createRevenueCatGateway } from "@/server/app-store-billing";
import { resolveOwnAccountFromRequest } from "@/server/auth";
import { createBillingStore, createStripeGateway } from "@/server/billing";

// Appelée par l'appli Coach (iPhone ou Android) après un achat ou une restauration d'achat.
export async function POST(request: Request): Promise<Response> {
  const { store, disconnect } = await createBillingStore();
  try {
    const stripeEnabled = (await createStripeGateway()) !== null;
    return await createAppStoreSyncHandler(resolveOwnAccountFromRequest, store, createRevenueCatGateway(), stripeEnabled, console.error)(request);
  } finally {
    await disconnect();
  }
}
