import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import {
  buildDevelopmentPlan,
  isPastSession,
  sessionScopeLabels,
  summarizeDiagnostic,
  themeColors,
  type DiagnosticScores,
  type SavedTrainingSession,
  type SessionScope,
} from "@evolyfoot/domain";
import { router, useFocusEffect } from "expo-router";
import { usePullToRefresh } from "../lib/pull-to-refresh";
import { useCallback, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { ConvocationSettings } from "../components/convocation-settings";
import { CalendarIcon } from "../components/icons";
import { WeekSessions } from "../components/week-sessions";
import { useAuth } from "../lib/auth-context";
import { useSeasonCycle } from "../lib/season-cycle";
import { SeasonCycleList } from "../components/season-cycle-list";
import { PagePhoto } from "../components/page-photo";
import { PHOTO_TITLE_WIDTH, usePhotoHeaderHeight } from "../lib/photo-header";
import { themedStyles } from "../lib/themed-styles";

const demoScores: DiagnosticScores = { availability: 3, scanning: 2, progression: 4, reactionAfterLoss: 1 };

export default function SeancesScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { team, diagnosticScores, listSessions } = useAuth();
  const [sessions, setSessions] = useState<readonly SavedTrainingSession[]>([]);
  // Vue par semaine (séances datées, convocations) ou par cycle (créneaux à préparer).
  const [view, setView] = useState<"week" | "cycle">("week");
  // Filtre de l'onglet : séances à venir ou passées.
  const [scope, setScope] = useState<SessionScope>("upcoming");
  const [now] = useState(() => Date.now());
  const plan = buildDevelopmentPlan(summarizeDiagnostic(diagnosticScores ?? demoScores));
  const slotLabels: readonly string[] = team?.trainingDays.length ? team.trainingDays : ["Séance 1"];
  // Avec une saison guidée, la vue « Par cycle » suit les cycles de 4 semaines de la saison.
  const season = useSeasonCycle();
  const refreshControl = usePullToRefresh(async () => setSessions(await listSessions()));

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

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]} refreshControl={refreshControl}>
        <Text style={styles.step}>MES SÉANCES</Text>
        <Text style={styles.title}>Le cycle, séance par séance.</Text>
        <ConvocationSettings />
        <View accessibilityRole="tablist" style={styles.tabs}>
          {(
            [
              ["week", "Par semaine"],
              ["cycle", "Par cycle"],
            ] as const
          ).map(([value, label]) => (
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: view === value }}
              key={value}
              onPress={() => setView(value)}
              style={[styles.tab, view === value && styles.tabActive]}
            >
              <Text style={[styles.tabText, view === value && styles.tabTextActive]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <View accessibilityRole="tablist" style={styles.filters}>
          {(["upcoming", "past"] as const).map((value) => (
            <TouchableOpacity
              accessibilityRole="tab"
              accessibilityState={{ selected: scope === value }}
              key={value}
              onPress={() => setScope(value)}
              style={[styles.filter, scope === value && styles.filterActive]}
            >
              <Text style={[styles.filterText, scope === value && styles.filterTextActive]}>{sessionScopeLabels[value]}</Text>
            </TouchableOpacity>
          ))}
        </View>
        {view === "week" ? <WeekSessions scope={scope} /> : null}
        {view === "cycle" && season.currentCycle ? (
          <SeasonCycleList
            currentCycle={season.currentCycle}
            currentSeasonWeek={season.currentSeasonWeek}
            cycles={season.cycles}
            prepared={season.prepared}
            slotLabels={slotLabels}
            scope={scope}
            startDate={season.program?.startDate ?? null}
            trainingDays={team?.trainingDays ?? []}
          />
        ) : null}
        {view === "cycle" &&
          !season.program &&
          plan.weeks
            .filter((week) =>
              slotLabels.some(
                (_, slot) =>
                  isPastSession(sessions.find((session) => session.weekNumber === week.week && session.slot === slot)?.meetingAt, now) === (scope === "past"),
              ),
            )
            .map((week) => (
              <View key={week.week} style={[styles.week, { borderLeftWidth: 4, borderLeftColor: themeColors[week.theme] }]}>
                <Text style={styles.weekTitle}>
                  Semaine {week.week} · {week.phase}
                </Text>
                <Text style={styles.weekTheme}>{week.theme}</Text>
                {slotLabels.map((label, slot) => {
                  const saved = sessions.find((session) => session.weekNumber === week.week && session.slot === slot);
                  if (isPastSession(saved?.meetingAt, now) !== (scope === "past")) return null;
                  return (
                    // Un vrai bouton par créneau : icône, jour, statut et action. router.push plutôt
                    // qu’un <Link asChild> (dont le style en tableau fait planter le rendu web).
                    <TouchableOpacity
                      accessibilityHint={saved ? "Ouvre la séance préparée" : "Génère la séance à partir du plan"}
                      accessibilityLabel={`${label}, semaine ${week.week} : ${saved ? "séance prête" : "à générer"}`}
                      accessibilityRole="button"
                      key={slot}
                      onPress={() => router.push(`/session?week=${week.week}&slot=${slot}`)}
                      style={[styles.slot, saved ? styles.slotSaved : styles.slotFree]}
                    >
                      <View style={[styles.slotIcon, saved && styles.slotIconSaved]}>
                        <CalendarIcon color={saved ? colors.primaryInk : colors.primary} size={18} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.slotLabel}>{label}</Text>
                        <Text style={styles.slotStatus}>{saved ? (saved.title ?? "Séance prête") : "À générer"}</Text>
                      </View>
                      <View style={[styles.slotButton, saved ? styles.slotButtonSaved : styles.slotButtonFree]}>
                        <Text style={[styles.slotButtonText, !saved && styles.slotButtonTextFree]}>{saved ? "Ouvrir" : "Générer"}</Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 48 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    title: {
      maxWidth: PHOTO_TITLE_WIDTH,
      fontSize: 28,
      color: colors.ink,
      marginTop: 10,
      marginBottom: 20,
      fontFamily: fonts.display,
      textTransform: "uppercase",
    },
    tabs: {
      flexDirection: "row",
      gap: 6,
      padding: 4,
      marginBottom: spacing.md,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    tab: { flex: 1, alignItems: "center", paddingVertical: 9, borderRadius: radii.pill },
    tabActive: { backgroundColor: colors.primary },
    tabText: { color: colors.muted, fontSize: 13, fontWeight: "800" },
    tabTextActive: { color: colors.primaryInk },
    filters: { flexDirection: "row", gap: 8, marginBottom: spacing.md },
    filter: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
    filterActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    filterText: { color: colors.muted, fontSize: 13, fontWeight: "800" },
    filterTextActive: { color: colors.primaryInk },
    week: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginBottom: 12 },
    weekTitle: { fontSize: 14, fontWeight: "800", color: colors.ink },
    weekTheme: { fontSize: 12, color: colors.muted, marginTop: 4, marginBottom: 10 },
    slot: {
      minHeight: 64,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 12,
      marginTop: 8,
      borderRadius: radii.sm,
      borderWidth: 1,
    },
    slotSaved: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    slotFree: { borderColor: colors.line, backgroundColor: colors.paper },
    slotIcon: {
      width: 38,
      height: 38,
      borderRadius: 19,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    slotIconSaved: { backgroundColor: colors.primary, borderColor: colors.primary },
    slotLabel: { fontSize: 14, fontWeight: "800", color: colors.ink },
    slotStatus: { fontSize: 12, color: colors.muted, marginTop: 2 },
    slotButton: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: radii.pill },
    slotButtonSaved: { backgroundColor: colors.primary },
    slotButtonFree: { borderWidth: 1, borderColor: colors.primary },
    slotButtonText: { fontSize: 12, fontWeight: "900", color: colors.primaryInk },
    slotButtonTextFree: { color: colors.primary },
  }),
);
