import {
  buildDevelopmentPlan,
  seasonCycleAsPlan,
  summarizeDiagnostic,
  themeColors,
  trainingCycleWeekCount,
  type DiagnosticScores,
  type SavedTrainingSession,
} from "@evolyfoot/domain";
import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import { openSeasonSlot, useSeasonCycle } from "../lib/season-cycle";
import { themedStyles } from "../lib/themed-styles";
import { PagePhoto } from "../components/page-photo";
import { PHOTO_TITLE_WIDTH, usePhotoHeaderHeight } from "../lib/photo-header";
import { snackbar } from "../components/snackbar";

// Diagnostic de démonstration, utilisé tant que l'éducateur connecté n'a pas encore fait le
// sien (mobile est entièrement protégé par connexion -- voir _layout.tsx -- donc jamais utilisé
// pour un visiteur anonyme).
const demoScores: DiagnosticScores = { availability: 3, scanning: 2, progression: 4, reactionAfterLoss: 1 };

export default function PlanScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { diagnosticScores, team, listSessions, startNextCycle } = useAuth();
  const [sessions, setSessions] = useState<readonly SavedTrainingSession[]>([]);
  // Avec une saison guidée : le cycle de 4 semaines de la saison en cours (voir useSeasonCycle).
  const { currentCycle, nextGuided } = useSeasonCycle();
  const plan = currentCycle ? seasonCycleAsPlan(currentCycle) : buildDevelopmentPlan(summarizeDiagnostic(diagnosticScores ?? demoScores));
  const cycleComplete = sessions.length >= Math.max(team?.trainingDays.length ?? 1, 1) * trainingCycleWeekCount;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listSessions().then((list) => {
        if (!cancelled) {
          setSessions(list);
        }
      });
      return () => {
        cancelled = true;
      };
    }, [listSessions]),
  );

  async function nextCycle() {
    const result = await startNextCycle();
    if (result.ok) {
      router.push("/diagnostic");
    } else {
      snackbar.show(`Le cycle suivant n’a pas démarré. ${result.error}`, "error");
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]}>
        <Text style={styles.step}>{currentCycle ? "MA SAISON" : "ÉTAPE 3 SUR 3"}</Text>
        <Text style={styles.title}>
          {currentCycle ? `Cycle ${currentCycle.number} sur ${currentCycle.count} de ta saison.` : "Ton premier cycle est prêt."}
        </Text>
        <Text style={styles.body}>{plan.explanation}</Text>
        {plan.weeks.map((week) => (
          <View key={week.week} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: themeColors[week.theme] }]}>
            <View style={styles.number}>
              <Text style={styles.numberText}>S{week.week}</Text>
            </View>
            <View style={styles.content}>
              <Text style={styles.phase}>
                {week.phase.toUpperCase()} · <Text style={{ color: themeColors[week.theme] }}>{week.theme}</Text>
              </Text>
              <Text style={styles.intention}>{week.intention}</Text>
              <Text style={styles.observable}>{week.observable}</Text>
            </View>
          </View>
        ))}
        {currentCycle ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => (nextGuided ? openSeasonSlot(nextGuided.slot.sessionNumber, nextGuided.week, nextGuided.index) : router.push("/saison"))}
            style={styles.sessionButton}
          >
            <Text style={styles.sessionButtonText}>{nextGuided ? "Préparer la prochaine séance →" : "Voir ma saison →"}</Text>
          </TouchableOpacity>
        ) : cycleComplete ? (
          <TouchableOpacity accessibilityRole="button" onPress={nextCycle} style={styles.sessionButton}>
            <Text style={styles.sessionButtonText}>Démarrer le cycle suivant →</Text>
          </TouchableOpacity>
        ) : (
          <Link asChild href="/session">
            <TouchableOpacity accessibilityRole="button" style={styles.sessionButton}>
              <Text style={styles.sessionButtonText}>Préparer la première séance →</Text>
            </TouchableOpacity>
          </Link>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 50 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary },
    title: { maxWidth: PHOTO_TITLE_WIDTH, fontSize: 30, color: colors.ink, marginTop: 10, fontFamily: fonts.display, textTransform: "uppercase" },
    body: { fontSize: 12, lineHeight: 19, color: colors.muted, marginTop: 8, marginBottom: 24 },
    card: {
      flexDirection: "row",
      gap: 12,
      padding: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.line,
      marginBottom: 10,
    },
    number: { width: 42, height: 42, borderRadius: 12, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
    numberText: { fontWeight: "800", color: colors.primary },
    content: { flex: 1 },
    phase: { fontSize: 12, fontWeight: "800", color: colors.primary },
    intention: { fontSize: 13, fontWeight: "800", color: colors.ink, marginTop: 5 },
    observable: { fontSize: 12, lineHeight: 14, color: colors.muted, marginTop: 6 },
    sessionButton: {
      alignItems: "center",
      justifyContent: "center",
      minHeight: 44,
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      marginTop: 14,
      padding: 15,
    },
    sessionButtonText: { color: colors.primaryInk, fontSize: 12, fontWeight: "800" },
  }),
);
