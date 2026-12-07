import type { BillingSummary } from "@evolyfoot/database";
import { afterEach, describe, expect, it, vi } from "vitest";
import { appStoreStateOf, appUserIdsOf, createAppStoreSyncHandler, createRevenueCatWebhookHandler, type AppStoreGateway } from "./app-store-billing";
import type { PublicAccount } from "./auth";

const coachId = "0b6a3b7e-6f53-4d0e-9a0e-1f2b3c4d5e6f";
const coach: PublicAccount = { id: coachId, email: "c@example.test", displayName: "Karim", role: "coach", linkedPlayerId: null, emailVerified: true };
const assistant: PublicAccount = { ...coach, id: "adjoint-1", role: "assistant" };
const expiresAt = new Date("2027-01-07T10:00:00Z");

function summary(overrides: Partial<BillingSummary> = {}): BillingSummary {
  return {
    coachId,
    email: "c@example.test",
    displayName: "Karim",
    access: { state: "trial", trialEndsAt: new Date(Date.now() + 10 * 24 * 3600 * 1000), daysLeft: 10 },
    stripeCustomerId: null,
    stripeSubscriptionId: null,
    subscriptionStatus: null,
    billingCycle: null,
    currentPeriodEnd: null,
    cancelAt: null,
    billedExtraTeams: null,
    billedExtraCoaches: null,
    appStoreExpiresAt: null,
    appStoreWillRenew: null,
    lastReminder: null,
    extraTeams: 0,
    extraCoaches: 0,
    ...overrides,
  };
}

const gateway: AppStoreGateway = { subscriberState: vi.fn(async () => ({ expiresAt, productId: "evolyfoot_coach_monthly", willRenew: true })) };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.mocked(gateway.subscriberState).mockClear();
});

describe("appStoreStateOf", () => {
  it("lit l'accès coach et son renouvellement dans la réponse RevenueCat", () => {
    const state = appStoreStateOf(
      {
        entitlements: { coach: { expires_date: "2027-01-07T10:00:00Z", product_identifier: "evolyfoot_coach_season" } },
        subscriptions: { evolyfoot_coach_season: { unsubscribe_detected_at: "2026-12-20T10:00:00Z" } },
      },
      "coach",
    );
    expect(state).toEqual({ expiresAt, productId: "evolyfoot_coach_season", willRenew: false });
  });

  it("renvoie un état vide sans accès coach", () => {
    expect(appStoreStateOf({ entitlements: {} }, "coach")).toEqual({ expiresAt: null, productId: null, willRenew: null });
    expect(appStoreStateOf(undefined, "coach").expiresAt).toBeNull();
  });
});

describe("appUserIdsOf", () => {
  it("garde les identifiants de compte et ignore les alias anonymes", () => {
    expect(appUserIdsOf({ app_user_id: coachId.toUpperCase(), aliases: ["$RCAnonymousID:abc", coachId], transferred_to: ["pas-un-uuid"] })).toEqual([coachId]);
  });
});

describe("createAppStoreSyncHandler", () => {
  it("relit l'abonnement du coach chez RevenueCat et l'enregistre", async () => {
    const applyAppStore = vi.fn(async () => true);
    let current = summary();
    const store = {
      summary: async () => current,
      applyAppStore: vi.fn(async (...args: Parameters<typeof applyAppStore>) => {
        current = summary({ access: { state: "subscribed", status: "app_store" }, appStoreExpiresAt: expiresAt, appStoreWillRenew: true });
        return applyAppStore(...args);
      }),
    };
    const response = await createAppStoreSyncHandler(
      async () => coach,
      store,
      gateway,
      true,
      () => undefined,
    )(new Request("https://evolyfoot.test/api/billing/app-store/sync", { method: "POST" }));
    expect(response.status).toBe(200);
    expect(gateway.subscriberState).toHaveBeenCalledWith(coachId);
    expect(applyAppStore).toHaveBeenCalledWith(coachId, { expiresAt, productId: "evolyfoot_coach_monthly", willRenew: true });
    const body = await response.json();
    expect(body.billing).toMatchObject({ store: "app_store", access: { state: "subscribed" }, currentPeriodEnd: expiresAt.toISOString(), cancelAt: null });
  });

  it("refuse un adjoint et répond 503 tant que RevenueCat n'est pas configuré", async () => {
    const store = { summary: async () => summary(), applyAppStore: vi.fn() };
    const request = () => new Request("https://evolyfoot.test/api/billing/app-store/sync", { method: "POST" });
    expect(
      (
        await createAppStoreSyncHandler(
          async () => assistant,
          store,
          gateway,
          true,
          () => undefined,
        )(request())
      ).status,
    ).toBe(403);
    expect(
      (
        await createAppStoreSyncHandler(
          async () => coach,
          store,
          null,
          true,
          () => undefined,
        )(request())
      ).status,
    ).toBe(503);
    expect(store.applyAppStore).not.toHaveBeenCalled();
  });
});

describe("createRevenueCatWebhookHandler", () => {
  const webhook = (authorization: string | null) =>
    new Request("https://evolyfoot.test/api/billing/revenuecat", {
      method: "POST",
      headers: authorization ? { authorization } : {},
      body: JSON.stringify({ event: { type: "RENEWAL", app_user_id: coachId } }),
    });

  it("refuse un appel sans le bon en-tête Authorization", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "secret-attendu");
    const store = { applyAppStore: vi.fn() };
    expect((await createRevenueCatWebhookHandler(store, gateway, () => undefined)(webhook(null))).status).toBe(401);
    expect((await createRevenueCatWebhookHandler(store, gateway, () => undefined)(webhook("autre-secret"))).status).toBe(401);
    expect(store.applyAppStore).not.toHaveBeenCalled();
  });

  it("relit chez RevenueCat le coach concerné par l'événement", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "secret-attendu");
    const store = { applyAppStore: vi.fn(async () => true) };
    const response = await createRevenueCatWebhookHandler(store, gateway, () => undefined)(webhook("secret-attendu"));
    expect(response.status).toBe(200);
    expect(store.applyAppStore).toHaveBeenCalledWith(coachId, { expiresAt, productId: "evolyfoot_coach_monthly", willRenew: true });
  });

  it("répond 503 tant que le secret du webhook n'est pas configuré", async () => {
    vi.stubEnv("REVENUECAT_WEBHOOK_AUTH", "");
    expect((await createRevenueCatWebhookHandler({ applyAppStore: vi.fn() }, gateway, () => undefined)(webhook("x"))).status).toBe(503);
  });
});
