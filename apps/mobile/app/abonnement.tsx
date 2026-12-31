import { colors, fonts, radii, spacing } from "@evolyfoot/design-tokens";
import { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { apiBaseUrl } from "../lib/api";
import { useAuth } from "../lib/auth-context";
import { fetchBilling, syncAppStoreBilling, type BillingState } from "../lib/billing";
import {
  buyPlan,
  coachPlans,
  inAppPurchaseAvailable,
  manageSubscriptions,
  offerCodeRedemptionAvailable,
  onStoreSubscription,
  redeemOfferCode,
  restorePurchases,
  storeName,
  type CoachPlan,
} from "../lib/purchases";
import { themedStyles } from "../lib/themed-styles";
import { SnackbarMessage } from "../components/snackbar";

const manageSubscriptionsUrl =
  Platform.OS === "android" ? "https://play.google.com/store/account/subscriptions" : "https://apps.apple.com/account/subscriptions";

const periodLabels: Record<CoachPlan["period"], { title: string; per: string; detail: string }> = {
  monthly: { title: "Mensuel", per: "/mois", detail: "Renouvelé chaque mois" },
  season: { title: "À la saison", per: "/an", detail: "Renouvelé chaque année" },
};

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

// Abonnement Coach dans l'appli : achat intégré Apple (iPhone) ou Google Play (Android), restauration des
// achats et gestion depuis les réglages du magasin. La formule de base : 1 coach et 1 équipe.
export default function SubscriptionScreen() {
  const { educator, apiRequest } = useAuth();
  const [billing, setBilling] = useState<BillingState | null | undefined>(undefined);
  const [plans, setPlans] = useState<CoachPlan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const coachId = educator?.id ?? null;

  useEffect(() => {
    let cancelled = false;
    fetchBilling(apiRequest).then((result) => {
      if (!cancelled) setBilling(result);
    });
    return () => {
      cancelled = true;
    };
  }, [apiRequest]);

  const canBuy = inAppPurchaseAvailable() && billing?.canManage === true && billing.access.state !== "subscribed" && coachId !== null;

  useEffect(() => {
    if (!canBuy || !coachId) return;
    let cancelled = false;
    coachPlans(coachId)
      .then((result) => {
        if (!cancelled) setPlans(result);
      })
      .catch(() => {
        if (!cancelled) {
          setPlans([]);
          setMessage(`Impossible de charger les offres ${Platform.OS === "android" ? "de Google Play" : "de l’App Store"} pour le moment.`);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [canBuy, coachId]);

  // Code promo validé dans la fenêtre d'Apple : la transaction arrive après coup, on resynchronise alors.
  useEffect(() => {
    if (!canBuy || !coachId) return;
    let stop: (() => void) | null = null;
    let cancelled = false;
    onStoreSubscription(coachId, () => {
      syncAppStoreBilling(apiRequest).then((updated) => {
        if (!updated || cancelled) return;
        setBilling(updated);
        if (updated.access.state === "subscribed") setMessage("Code promo appliqué : ton abonnement est actif.");
      });
    })
      .then((unsubscribe) => {
        if (cancelled) unsubscribe();
        else stop = unsubscribe;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [canBuy, coachId, apiRequest]);

  async function refreshFromStore(): Promise<BillingState | null> {
    const updated = await syncAppStoreBilling(apiRequest);
    if (updated) setBilling(updated);
    return updated;
  }

  async function subscribe(plan: CoachPlan) {
    if (!coachId) return;
    setBusy(true);
    setMessage("");
    try {
      if ((await buyPlan(coachId, plan)) === "cancelled") return;
      const updated = await refreshFromStore();
      if (updated?.access.state === "subscribed") {
        setMessage("Merci ! Ton abonnement est actif.");
      } else {
        setMessage("Achat reçu : ton abonnement s’active dans quelques instants.");
      }
    } catch {
      setMessage("L’achat n’a pas abouti. Aucun montant n’a été prélevé.");
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    if (!coachId) return;
    setBusy(true);
    setMessage("");
    try {
      await restorePurchases(coachId);
      const updated = await refreshFromStore();
      setMessage(updated?.access.state === "subscribed" ? "Abonnement restauré." : `Aucun abonnement à restaurer pour ce compte ${storeName}.`);
    } catch {
      setMessage("Impossible de restaurer les achats pour le moment.");
    } finally {
      setBusy(false);
    }
  }

  async function redeem() {
    if (!coachId) return;
    setMessage("");
    try {
      await redeemOfferCode(coachId);
    } catch {
      setMessage("Impossible d’ouvrir la saisie du code pour le moment.");
    }
  }

  async function manage() {
    if (!coachId) return;
    await manageSubscriptions(coachId).catch(() => Linking.openURL(manageSubscriptionsUrl));
  }

  if (billing === undefined) {
    return (
      <SafeAreaView style={styles.safe}>
        <ActivityIndicator color={colors.primary} style={{ marginTop: 96 }} />
      </SafeAreaView>
    );
  }

  const subscribed = billing?.access.state === "subscribed";

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.title}>Abonnement Coach</Text>
        <Text style={styles.body}>
          Accès complet à EvolyFoot : séances, saison guidée, matchs, convocations et suivi des joueurs, pour 1 coach et 1 équipe.
        </Text>

        {billing === null ? (
          <Text style={styles.body}>Impossible de charger ton abonnement pour le moment.</Text>
        ) : subscribed ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>{billing.cancelAt ? "Abonnement résilié" : "Abonnement actif"}</Text>
            <Text style={styles.cardText}>
              {billing.cancelAt
                ? `Accès complet jusqu’au ${longDate(billing.cancelAt)}.`
                : billing.currentPeriodEnd
                  ? `Prochaine échéance le ${longDate(billing.currentPeriodEnd)}.`
                  : "Ton accès est complet."}
            </Text>
            {billing.store === "app_store" && billing.canManage ? (
              <TouchableOpacity accessibilityRole="button" onPress={manage} style={styles.secondary}>
                <Text style={styles.secondaryText}>Gérer mon abonnement</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : !billing.canManage ? (
          <Text style={styles.body}>Seul le coach titulaire de l’équipe gère l’abonnement.</Text>
        ) : !inAppPurchaseAvailable() ? (
          <Text style={styles.body}>L’abonnement dans l’appli n’est pas encore disponible.</Text>
        ) : plans === null ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
        ) : (
          <>
            {plans.map((plan) => (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={busy}
                key={plan.period}
                onPress={() => subscribe(plan)}
                style={[styles.plan, busy && styles.disabled]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.planTitle}>{periodLabels[plan.period].title}</Text>
                  <Text style={styles.planDetail}>{periodLabels[plan.period].detail}</Text>
                </View>
                <Text style={styles.planPrice}>
                  {plan.price}
                  {periodLabels[plan.period].per}
                </Text>
              </TouchableOpacity>
            ))}
            <Text style={styles.legal}>
              {Platform.OS === "android"
                ? "Paiement débité sur ton compte Google Play à la confirmation de l’achat. L’abonnement se renouvelle automatiquement, sauf résiliation avant la fin de la période en cours, depuis les abonnements du Play Store."
                : "Paiement débité sur ton compte Apple à la confirmation de l’achat. L’abonnement se renouvelle automatiquement, sauf résiliation au moins 24 h avant la fin de la période en cours, depuis les réglages de ton compte Apple."}
            </Text>
          </>
        )}

        {busy ? <ActivityIndicator color={colors.primary} style={{ marginTop: 16 }} /> : null}
        <SnackbarMessage onShown={setMessage} text={message} />

        {billing?.canManage && inAppPurchaseAvailable() && !subscribed ? (
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={restore} style={styles.link}>
            <Text style={styles.linkText}>Restaurer mes achats</Text>
          </TouchableOpacity>
        ) : null}

        {canBuy && offerCodeRedemptionAvailable() ? (
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={redeem} style={styles.link}>
            <Text style={styles.linkText}>J’ai un code promo</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.legalLinks}>
          <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL(`${apiBaseUrl()}/cgu`)}>
            <Text style={styles.legalLink}>Conditions d’utilisation</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="link" onPress={() => Linking.openURL(`${apiBaseUrl()}/confidentialite`)}>
            <Text style={styles.legalLink}>Confidentialité</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingTop: 24, paddingBottom: 48 },
    title: { fontSize: 30, color: colors.ink, fontFamily: fonts.display, textTransform: "uppercase" },
    body: { fontSize: 14, lineHeight: 21, color: colors.muted, marginTop: 10, marginBottom: 18 },
    card: { backgroundColor: colors.surface, borderColor: colors.line, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
    cardTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
    cardText: { fontSize: 14, lineHeight: 20, color: colors.muted, marginTop: 6 },
    plan: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 64,
      marginBottom: 12,
      paddingHorizontal: spacing.md,
      paddingVertical: 12,
      backgroundColor: colors.surface,
      borderColor: colors.primary,
      borderWidth: 1,
      borderRadius: radii.md,
    },
    disabled: { opacity: 0.5 },
    planTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
    planDetail: { fontSize: 12, color: colors.muted, marginTop: 2 },
    planPrice: { fontSize: 18, fontWeight: "800", color: colors.primary },
    legal: { fontSize: 11, lineHeight: 16, color: colors.muted, marginTop: 4 },
    message: { fontSize: 14, color: colors.ink, marginTop: 16 },
    secondary: {
      minHeight: 44,
      marginTop: 14,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    secondaryText: { color: colors.primary, fontSize: 14, fontWeight: "800" },
    link: { minHeight: 44, marginTop: 12, alignItems: "center", justifyContent: "center" },
    linkText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
    legalLinks: { flexDirection: "row", justifyContent: "center", gap: 24, marginTop: 20 },
    legalLink: { color: colors.muted, fontSize: 12, textDecorationLine: "underline" },
  }),
);
