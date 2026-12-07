import { timingSafeEqual } from "node:crypto";
import { EducatorNotFoundError, type AppStoreSubscriptionUpdate, type BillingSummary } from "@evolyfoot/database";
import { databaseErrorResponse } from "./api-errors";
import type { PublicAccount } from "./auth";
import { toBillingView } from "./billing";

// Abonnement pris dans l'appli Coach iPhone (achat intégré Apple, exigé par la règle 3.1.1 de l'App
// Store). RevenueCat valide les reçus Apple ; l'identifiant d'utilisateur RevenueCat est l'identifiant du
// coach titulaire. Le serveur ne croit jamais l'appli : il relit l'état chez RevenueCat avec la clé secrète.

export interface AppStoreGateway {
  subscriberState(coachId: string): Promise<AppStoreSubscriptionUpdate>;
}

export interface AppStoreStore {
  summary(accountId: string): Promise<BillingSummary>;
  applyAppStore(coachId: string, update: AppStoreSubscriptionUpdate): Promise<boolean>;
}

type Resolve = (request: Request) => Promise<PublicAccount | null>;
type Log = (error: unknown) => void;

const revenueCatApi = "https://api.revenuecat.com/v1";
const fetchTimeoutMs = 8000;

function entitlementId(): string {
  return process.env.REVENUECAT_ENTITLEMENT?.trim() || "coach";
}

interface RevenueCatSubscriber {
  entitlements?: Record<string, { expires_date?: string | null; product_identifier?: string | null }>;
  subscriptions?: Record<string, { unsubscribe_detected_at?: string | null; billing_issues_detected_at?: string | null }>;
}

// Lit la réponse de GET /v1/subscribers/{id} : l'accès « coach » et son renouvellement.
export function appStoreStateOf(subscriber: RevenueCatSubscriber | null | undefined, entitlement = entitlementId()): AppStoreSubscriptionUpdate {
  const granted = subscriber?.entitlements?.[entitlement];
  const expiresAt = granted?.expires_date ? new Date(granted.expires_date) : null;
  if (!granted || !expiresAt || Number.isNaN(expiresAt.getTime())) {
    return { expiresAt: null, productId: null, willRenew: null };
  }
  const productId = granted.product_identifier ?? null;
  const subscription = productId ? subscriber?.subscriptions?.[productId] : undefined;
  return { expiresAt, productId, willRenew: subscription ? !subscription.unsubscribe_detected_at && !subscription.billing_issues_detected_at : null };
}

// Passerelle RevenueCat réelle, ou null tant que REVENUECAT_SECRET_KEY n'est pas définie.
export function createRevenueCatGateway(): AppStoreGateway | null {
  const secretKey = process.env.REVENUECAT_SECRET_KEY?.trim();
  if (!secretKey) return null;
  return {
    async subscriberState(coachId) {
      const response = await fetch(`${revenueCatApi}/subscribers/${encodeURIComponent(coachId)}`, {
        headers: { authorization: `Bearer ${secretKey}`, accept: "application/json" },
        signal: AbortSignal.timeout(fetchTimeoutMs),
      });
      if (!response.ok) {
        throw new Error(`RevenueCat a répondu ${response.status}`);
      }
      const body = (await response.json()) as { subscriber?: RevenueCatSubscriber };
      return appStoreStateOf(body.subscriber);
    },
  };
}

function errorResponse(error: unknown, log: Log): Response {
  if (error instanceof EducatorNotFoundError) {
    return Response.json({ error: "Authentification requise." }, { status: 401 });
  }
  const databaseResponse = databaseErrorResponse(error, log);
  if (databaseResponse) return databaseResponse;
  log(error);
  return Response.json({ error: "Une erreur est survenue." }, { status: 500 });
}

// POST, après un achat ou une restauration dans l'appli : relit l'abonnement du coach chez RevenueCat.
export function createAppStoreSyncHandler(resolveAccount: Resolve, store: AppStoreStore, gateway: AppStoreGateway | null, stripeEnabled: boolean, log: Log) {
  return async (request: Request) => {
    if (!gateway) {
      return Response.json({ error: "L’achat dans l’appli n’est pas encore activé." }, { status: 503 });
    }
    const account = await resolveAccount(request);
    if (!account || account.role === "player") {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    try {
      const summary = await store.summary(account.id);
      if (account.id !== summary.coachId) {
        return Response.json({ error: "Seul le coach titulaire gère l’abonnement." }, { status: 403 });
      }
      await store.applyAppStore(summary.coachId, await gateway.subscriberState(summary.coachId));
      return Response.json({ billing: toBillingView(await store.summary(account.id), account, stripeEnabled) });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}

function sameSecret(received: string | null, expected: string): boolean {
  if (!received) return false;
  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Les comptes ont des identifiants UUID : le reste (alias anonymes, identifiants inconnus) est ignoré.
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Identifiants concernés par un événement RevenueCat (achat, renouvellement, expiration, transfert...).
export function appUserIdsOf(event: unknown): string[] {
  const record = (event ?? {}) as Record<string, unknown>;
  const ids = new Set<string>();
  for (const key of ["app_user_id", "original_app_user_id", "aliases", "transferred_from", "transferred_to"]) {
    const value = record[key];
    for (const id of Array.isArray(value) ? value : [value]) {
      if (typeof id === "string" && uuidPattern.test(id)) ids.add(id.toLowerCase());
    }
  }
  return [...ids].slice(0, 10);
}

// Webhook RevenueCat : authentifié par l'en-tête Authorization configuré chez RevenueCat. L'événement ne
// sert qu'à savoir quel coach relire : l'état vient toujours de l'API RevenueCat.
export function createRevenueCatWebhookHandler(store: Pick<AppStoreStore, "applyAppStore">, gateway: AppStoreGateway | null, log: Log) {
  return async (request: Request) => {
    const expected = process.env.REVENUECAT_WEBHOOK_AUTH?.trim();
    if (!gateway || !expected) {
      return Response.json({ error: "L’achat dans l’appli n’est pas encore activé." }, { status: 503 });
    }
    if (!sameSecret(request.headers.get("authorization"), expected)) {
      return Response.json({ error: "Authentification requise." }, { status: 401 });
    }
    const body = (await request.json().catch(() => null)) as { event?: unknown } | null;
    try {
      for (const coachId of appUserIdsOf(body?.event)) {
        await store.applyAppStore(coachId, await gateway.subscriberState(coachId));
      }
      return Response.json({ received: true });
    } catch (error) {
      return errorResponse(error, log);
    }
  };
}
