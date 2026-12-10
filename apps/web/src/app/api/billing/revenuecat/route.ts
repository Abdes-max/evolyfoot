import { createRevenueCatGateway, createRevenueCatWebhookHandler } from "@/server/app-store-billing";
import { createBillingStore } from "@/server/billing";

// Appelé par RevenueCat (achat, renouvellement, résiliation, expiration dans l'appli iPhone ou Android), sans session :
// l'en-tête Authorization configuré chez RevenueCat fait foi.
export async function POST(request: Request): Promise<Response> {
  const { store, disconnect } = await createBillingStore();
  try {
    return await createRevenueCatWebhookHandler(store, createRevenueCatGateway(), console.error)(request);
  } finally {
    await disconnect();
  }
}
