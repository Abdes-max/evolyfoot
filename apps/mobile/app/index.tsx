import { colors, getTheme, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import {
  nextEvent,
  nextEventKindLabels,
  buildDevelopmentPlan,
  buildPrioritizedSeason,
  currentCycleWeek,
  firstFreeCycleSlot,
  guidedSeasonCycle,
  nextSeasonSlot,
  seasonCycleAsPlan,
  seasonCycleAt,
  seasonCycles,
  seasonWeekAt,
  themeColors,
  type DevelopmentTheme,
  summarizeDiagnostic,
  trainingCycleWeekCount,
  type SavedTrainingSession,
} from "@evolyfoot/domain";
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Link, router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { CardGlow } from "../components/card-glow";
import { CalendarIcon, ClockIcon, PinIcon } from "../components/icons";
import { TeamCrest } from "../components/team-crest";
import { ThemeToggle } from "../components/theme-toggle";
import { NotificationBell } from "../components/notification-bell";
import { useAuth, type MobileMatch } from "../lib/auth-context";
import { competitionKinds, withTimes, type Competition, type CompetitionKind } from "../lib/competitions";
import { useUnread } from "../lib/push";
import { themedStyles } from "../lib/themed-styles";

function initials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

function sessionDuration(session: SavedTrainingSession): number {
  return session.blocks.reduce((total, block) => total + block.durationMinutes, 0);
}

function meetingLabel(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

export default function HomeScreen() {
  const { educator, team, diagnosticScores, listSessions, listMatches, apiRequest, logout, sessionToken } = useAuth();
  const { unreadCount } = useUnread(sessionToken);
  const [sessions, setSessions] = useState<readonly SavedTrainingSession[]>([]);
  const [now] = useState(() => Date.now());
  const [matches, setMatches] = useState<readonly MobileMatch[]>([]);
  const [competitions, setCompetitions] = useState<readonly { kind: CompetitionKind; item: Competition }[]>([]);
  const [season, setSeason] = useState<{ priorities: string[]; startDate: string } | null>(null);
  // Toutes les séances (cycles et saison guidée) : prochaine séance datée et séances préparées de la saison.
  const [allSessions, setAllSessions] = useState<readonly SavedTrainingSession[]>([]);
  const firstName = educator?.displayName.split(" ")[0] ?? "";
  const today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }).toUpperCase();

  // Relu à chaque retour sur l'accueil : une séance vient peut-être d'être validée.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      listSessions().then((list) => {
        if (!cancelled) {
          setSessions(list);
        }
      });
      listMatches().then((result) => {
        if (!cancelled && result.ok) setMatches(result.matches);
      });
      Promise.all(
        (["tournament", "plateau"] as const).map(async (kind) => {
          const { endpoint, listKey } = competitionKinds[kind];
          const response = await apiRequest(endpoint).catch(() => null);
          const body = response?.ok ? await response.json().catch(() => null) : null;
          return (Array.isArray(body?.[listKey]) ? (body[listKey] as Competition[]) : []).map((item) => ({ kind, item }));
        }),
      ).then((lists) => {
        if (!cancelled) setCompetitions(lists.flat());
      });
      apiRequest("/api/sessions?scope=season")
        .then((response) => (response?.ok ? response.json() : null))
        .then((body) => {
          if (!cancelled) setAllSessions(body?.sessions ?? []);
        })
        .catch(() => undefined);
      apiRequest("/api/season-program")
        .then((response) => (response?.ok ? response.json() : null))
        .then((body) => {
          if (!cancelled) setSeason(body?.program ?? null);
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [listSessions, listMatches, apiRequest]),
  );

  const slotsPerWeek = Math.max(team?.trainingDays.length ?? 1, 1);
  // Avec une saison guidée, le cycle affiché est celui de la saison (4 semaines de ses séances) ;
  // sans saison, le cycle court construit depuis le diagnostic (même logique que le web).
  const seasonPlanWeeks = season
    ? buildPrioritizedSeason({ priorities: season.priorities as DevelopmentTheme[], sessionsPerWeek: team?.sessionsPerWeek ?? 2, ageGroup: team?.ageGroup })
    : [];
  const currentSeasonWeek = season ? seasonWeekAt(new Date(`${season.startDate}T00:00:00`), new Date(now)) : 0;
  const seasonCycle = season ? seasonCycleAt(seasonCycles(seasonPlanWeeks), currentSeasonWeek) : null;
  const preparedSeasonSlots = allSessions.filter((session) => session.cycleNumber === guidedSeasonCycle);
  const activeWeek = seasonCycle
    ? (seasonCycle.weeks.find((cycleWeek) => cycleWeek.seasonWeek === currentSeasonWeek)?.weekInCycle ?? 1)
    : currentCycleWeek(sessions, slotsPerWeek);
  const plan = seasonCycle ? seasonCycleAsPlan(seasonCycle) : diagnosticScores ? buildDevelopmentPlan(summarizeDiagnostic(diagnosticScores)) : null;
  const week = plan?.weeks[activeWeek - 1];
  const totalSlots = seasonCycle
    ? Math.max(
        seasonCycle.weeks.reduce((sum, cycleWeek) => sum + cycleWeek.slots.length, 0),
        1,
      )
    : slotsPerWeek * trainingCycleWeekCount;
  const doneSlots = seasonCycle
    ? preparedSeasonSlots.filter((session) => seasonCycle.weeks.some((cycleWeek) => cycleWeek.seasonWeek === session.weekNumber)).length
    : Math.min(sessions.length, totalSlots);
  const progress = Math.min(100, Math.round((doneSlots / totalSlots) * 100));
  const upcoming = [...(allSessions.length > 0 ? allSessions : sessions)]
    .filter((session) => session.meetingAt && new Date(session.meetingAt).getTime() >= now)
    .sort((a, b) => new Date(a.meetingAt!).getTime() - new Date(b.meetingAt!).getTime())[0];
  const nextGuided = season ? nextSeasonSlot(seasonPlanWeeks, preparedSeasonSlots, currentSeasonWeek) : null;
  const freeSlot = season ? null : firstFreeCycleSlot(sessions, slotsPerWeek);
  const target = freeSlot ?? { weekNumber: activeWeek, slot: 0 };

  // Toute la carte « Prochaine séance » est cliquable : séance datée, sinon prochaine séance à préparer.
  function openNextSession() {
    if (upcoming) {
      if (upcoming.cycleNumber === guidedSeasonCycle) router.push(`/seance/${upcoming.id}`);
      else router.push(`/session?week=${upcoming.weekNumber}&slot=${upcoming.slot}`);
    } else if (nextGuided) {
      router.push({
        pathname: "/saison/seance/[number]",
        params: { number: String(nextGuided.slot.sessionNumber), semaine: String(nextGuided.week), creneau: String(nextGuided.index) },
      });
    } else if (season) {
      router.push("/saison");
    } else {
      router.push(`/session?week=${target.weekNumber}&slot=${target.slot}`);
    }
  }
  // Même logique que l’accueil web : le prochain match, tournoi ou plateau, puis l’avancement de la saison guidée.
  const next = nextEvent(
    [
      ...matches.map((match) => ({ kind: "match" as const, id: match.id, date: match.date ?? null, open: match.status === "scheduled", match })),
      ...competitions.map(({ kind, item }) => ({ kind, id: item.id, date: item.date, open: !item.finishedAt && !item.cancelledAt, competition: item })),
    ],
    new Date(now),
  );
  const nextMatch = next && "match" in next ? next.match : null;
  const nextCompetition = next && "competition" in next ? { kind: next.kind as CompetitionKind, item: next.competition } : null;

  function openNextEvent() {
    if (nextMatch) router.push({ pathname: "/match/[id]", params: { id: nextMatch.id } });
    else if (nextCompetition) router.push({ pathname: "/competition/[id]", params: { id: nextCompetition.item.id, kind: nextCompetition.kind } });
    else router.push("/match");
  }
  const seasonWeeks = seasonPlanWeeks;
  const seasonWeek = season ? Math.min(currentSeasonWeek, seasonWeeks.length) : 0;

  function confirmLogout() {
    Alert.alert("Mon compte", undefined, [
      { text: "Annuler", style: "cancel" },
      { text: "Mon profil", onPress: () => router.push("/profil") },
      { text: "Notifications", onPress: () => router.push("/reglages-notifications") },
      { text: "Se déconnecter", onPress: logout },
      { text: "Supprimer mon compte", style: "destructive", onPress: () => router.push("/compte") },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View pointerEvents="none" style={styles.pageGlow}>
        <CardGlow variant="page" />
      </View>
      <ScrollView contentContainerStyle={styles.page}>
        {/* Écusson et actions sur une ligne, salutation en pleine largeur dessous : le prénom n'est plus coupé
            par la cloche, le thème et l'avatar sur un écran de téléphone. */}
        <View style={styles.header}>
          {team ? <TeamCrest logo={team.logo} name={team.name} size={48} /> : <View />}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <NotificationBell />
            <ThemeToggle />
            <TouchableOpacity accessibilityLabel="Mon compte" accessibilityRole="button" onPress={confirmLogout} style={styles.avatar}>
              <Text style={styles.avatarText}>{educator ? initials(educator.displayName) : "?"}</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.greeting}>
          <Text style={styles.eyebrow}>{today}</Text>
          <Text style={styles.title}>Bonjour {firstName},</Text>
          <Text style={styles.subtitle}>{team ? `${team.name} · ${team.ageGroup}` : "Pas encore d’équipe"}</Text>
        </View>

        <Text style={styles.sectionTitle}>Prochaine séance</Text>
        <TouchableOpacity accessibilityRole="button" onPress={openNextSession} style={[styles.sessionCard, styles.primaryCard]}>
          <CardGlow variant="primary" />
          {upcoming?.meetingAt ? (
            <>
              <View style={styles.metaRow}>
                <ClockIcon color={primaryMutedColor()} size={14} />
                <Text style={[styles.eyebrow, styles.primaryChip]}>{meetingLabel(upcoming.meetingAt)}</Text>
              </View>
              <Text style={[styles.cardTitle, styles.primaryInk]}>{upcoming.title}</Text>
              <Text style={[styles.cardBody, styles.primaryMuted]}>
                {sessionDuration(upcoming)} min · {upcoming.playerCount} joueurs · {upcoming.theme}
              </Text>
            </>
          ) : (
            <>
              <Text style={[styles.eyebrow, styles.primaryMuted]}>À PRÉPARER</Text>
              <Text style={[styles.cardTitle, styles.primaryInk]}>Ta prochaine séance t’attend</Text>
              <Text style={[styles.cardBody, styles.primaryMuted]}>
                {nextGuided ? `Semaine ${nextGuided.week} de ta saison : une séance prête en un geste.` : "Une séance prête en un geste, à partir de ton plan."}
              </Text>
            </>
          )}
          <View style={[styles.button, styles.primaryButton]}>
            <Text style={styles.primaryButtonText}>{upcoming ? "Ouvrir la séance" : "Préparer ma séance"}</Text>
            <Text style={styles.primaryButtonText}>→</Text>
          </View>
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Match / Compétition</Text>
        <TouchableOpacity accessibilityRole="button" onPress={openNextEvent} style={[styles.sessionCard, styles.matchCard]}>
          <CardGlow variant="match" />
          {nextCompetition ? (
            <>
              <View style={styles.metaRow}>
                <CalendarIcon color={colors.muted} size={14} />
                <Text style={styles.eyebrow}>
                  {`${nextEventKindLabels[nextCompetition.kind]} · ${withTimes(nextCompetition.item.dateLabel, nextCompetition.item.startTime, nextCompetition.item.endTime)}`.toUpperCase()}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{nextCompetition.item.name}</Text>
              {nextCompetition.item.location ? (
                <View style={styles.metaRow}>
                  <PinIcon color={colors.primary} size={16} />
                  <Text style={styles.cardBody}>{nextCompetition.item.location}</Text>
                </View>
              ) : null}
            </>
          ) : nextMatch ? (
            <>
              <View style={styles.metaRow}>
                <CalendarIcon color={colors.muted} size={14} />
                <Text style={styles.eyebrow}>{`Match · ${withTimes(nextMatch.dateLabel, nextMatch.kickoffTime, nextMatch.endTime)}`.toUpperCase()}</Text>
              </View>
              <View style={styles.versus}>
                <Text style={styles.versusTeam}>{nextMatch.venue === "home" ? (team?.name ?? "Mon équipe") : nextMatch.opponent}</Text>
                <Text style={styles.versusMark}>VS</Text>
                <Text style={styles.versusTeam}>{nextMatch.venue === "home" ? nextMatch.opponent : (team?.name ?? "Mon équipe")}</Text>
              </View>
              {nextMatch.location ? (
                <View style={styles.metaRow}>
                  <PinIcon color={colors.primary} size={16} />
                  <Text style={styles.cardBody}>{nextMatch.location}</Text>
                </View>
              ) : null}
            </>
          ) : (
            <>
              <Text style={styles.cardTitle}>Rien de prévu</Text>
              <Text style={styles.cardBody}>Ajoute ton prochain match, tournoi ou plateau pour préparer la composition.</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Ma saison</Text>
        <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/saison")} style={styles.sessionCard}>
          {season ? (
            <>
              <Text style={styles.cardTitle}>
                Semaine {seasonWeek} sur {seasonWeeks.length}
              </Text>
              <Text style={styles.cardBody}>Priorités : {season.priorities.join(" · ")}</Text>
            </>
          ) : (
            <>
              <Text style={styles.cardTitle}>Lance ta saison guidée</Text>
              <Text style={styles.cardBody}>Choisis tes priorités : la saison se construit semaine par semaine.</Text>
            </>
          )}
        </TouchableOpacity>

        <Text style={styles.sectionTitle}>Thème du moment</Text>
        {plan && week ? (
          <TouchableOpacity accessibilityRole="button" onPress={() => router.push("/plan")} style={styles.focusCard}>
            <CardGlow variant="focus" />
            <Text style={styles.focusEyebrow}>
              {seasonCycle ? `CYCLE ${seasonCycle.number}/${seasonCycle.count} DE LA SAISON` : "PRIORITÉ DU CYCLE"} · SEMAINE {activeWeek}/
              {trainingCycleWeekCount}
            </Text>
            <Text style={[styles.focusTitle, { color: themeColors[week.theme] }]}>{week.theme}</Text>
            <Text style={styles.focusBody}>{week.intention}</Text>
            <View style={styles.progress}>
              <View style={[styles.progressValue, { width: `${progress}%` }]} />
            </View>
            <View style={styles.row}>
              <Text style={styles.focusMeta}>
                {doneSlots}/{totalSlots} séances préparées
              </Text>
              <Text style={styles.focusMeta}>{progress}% · Voir le plan →</Text>
            </View>
          </TouchableOpacity>
        ) : (
          <Link href="/diagnostic" asChild>
            <TouchableOpacity accessibilityRole="button" style={styles.focusCard}>
              <CardGlow variant="focus" />
              <Text style={styles.focusEyebrow}>POUR COMMENCER</Text>
              <Text style={styles.focusTitle}>Fais ton diagnostic</Text>
              <Text style={styles.focusBody}>Il choisit les priorités de ton cycle de quatre semaines.</Text>
            </TouchableOpacity>
          </Link>
        )}

        <Link href={`/observation?type=training&week=${activeWeek}`} asChild>
          <TouchableOpacity accessibilityRole="button" style={styles.observationButton}>
            <Text style={styles.observationText}>Observer ma séance</Text>
            <Text style={styles.observationText}>→</Text>
          </TouchableOpacity>
        </Link>

        <Link href="/observations" asChild>
          <TouchableOpacity accessibilityRole="button" style={styles.observationButton}>
            <Text style={styles.observationText}>Mes observations</Text>
            <Text style={styles.observationText}>→</Text>
          </TouchableOpacity>
        </Link>

        <Link href="/bibliotheque" asChild>
          <TouchableOpacity accessibilityRole="button" style={styles.observationButton}>
            <Text style={styles.observationText}>Bibliothèque d’exercices</Text>
            <Text style={styles.observationText}>→</Text>
          </TouchableOpacity>
        </Link>

        <Link href="/notifications" asChild>
          <TouchableOpacity
            accessibilityLabel={`Notifications${unreadCount > 0 ? `, ${unreadCount} non lues` : ""}`}
            accessibilityRole="button"
            style={styles.observationButton}
          >
            <Text style={styles.observationText}>Notifications</Text>
            {unreadCount > 0 ? (
              <View style={styles.unreadBadge}>
                <Text style={styles.unreadBadgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            ) : (
              <Text style={styles.observationText}>→</Text>
            )}
          </TouchableOpacity>
        </Link>

        <Link href="/onboarding" asChild>
          <TouchableOpacity accessibilityRole="button" style={styles.setupButton}>
            <Text style={styles.setupText}>{team ? "Modifier mon équipe" : "Configurer mon équipe"}</Text>
            <Text style={styles.setupText}>→</Text>
          </TouchableOpacity>
        </Link>
      </ScrollView>
    </SafeAreaView>
  );
}

const primaryMutedColor = () => (getTheme() === "light" ? "rgba(255, 255, 255, 0.88)" : "rgba(6, 35, 48, 0.75)");

const styles = themedStyles(() =>
  StyleSheet.create({
    metaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    unreadBadge: {
      minWidth: 22,
      height: 22,
      paddingHorizontal: 6,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "#ef4444",
    },
    unreadBadgeText: { fontSize: 12, fontWeight: "800", color: "#ffffff" },
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 48 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.md },
    greeting: { marginBottom: spacing.xl },
    eyebrow: { fontSize: 12, letterSpacing: 1.2, fontWeight: "800", color: colors.muted },
    title: { fontSize: 28, color: colors.ink, marginTop: 6, fontFamily: fonts.display, textTransform: "uppercase" },
    subtitle: { fontSize: 13, color: colors.muted, marginTop: 4 },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
    avatarText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    versus: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, marginVertical: spacing.sm },
    versusTeam: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: "800", textAlign: "center" },
    versusMark: { color: colors.muted, fontSize: 22, fontWeight: "900", fontStyle: "italic" },
    // Mêmes fonds que la vue d'ensemble du web (voir CardGlow) : carte « thème » en dégradé bleu nuit
    // bordée de cyan, halo cyan sur le prochain match, bouton en dégradé.
    focusCard: {
      padding: spacing.lg,
      borderRadius: 20,
      overflow: "hidden",
      backgroundColor: colors.primaryDark,
      borderWidth: 1,
      borderColor: "rgba(62, 198, 245, 0.4)",
      shadowColor: colors.primary,
      shadowOpacity: 0.16,
      shadowRadius: 13,
      shadowOffset: { width: 0, height: 0 },
    },
    focusEyebrow: { fontSize: 12, letterSpacing: 1, color: colors.lime, fontWeight: "800" },
    matchCard: { overflow: "hidden" },
    // Prochaine séance : carte cyan au texte foncé et bouton foncé, comme .session-card.home-primary.
    primaryCard: {
      overflow: "hidden",
      borderWidth: 0,
      shadowColor: colors.primary,
      shadowOpacity: 0.25,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 12 },
    },
    primaryInk: { color: colors.primaryInk },
    primaryMuted: { color: primaryMutedColor() },
    primaryChip: {
      color: colors.primaryInk,
      fontSize: 12,
      letterSpacing: 0,
      paddingVertical: 4,
      paddingHorizontal: 10,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: getTheme() === "light" ? "rgba(255, 255, 255, 0.5)" : "rgba(6, 35, 48, 0.35)",
      backgroundColor: getTheme() === "light" ? "rgba(255, 255, 255, 0.16)" : "rgba(6, 35, 48, 0.12)",
      overflow: "hidden",
    },
    primaryButton: { backgroundColor: colors.primaryInk },
    primaryButtonText: { fontSize: 12, fontWeight: "800", color: getTheme() === "light" ? colors.primary : "#ffffff" },
    pageGlow: { position: "absolute", top: 0, left: 0, right: 0, height: 320 },
    focusTitle: { fontSize: 23, lineHeight: 29, fontWeight: "800", color: colors.ink, marginTop: 24 },
    focusBody: { fontSize: 12, lineHeight: 19, color: colors.muted, marginTop: 10 },
    progress: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,.08)", marginTop: 24, overflow: "hidden" },
    progressValue: { height: 6, backgroundColor: colors.primary, borderRadius: 3 },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    focusMeta: { fontSize: 12, color: colors.muted, marginTop: 10 },
    sectionTitle: { fontSize: 18, fontWeight: "800", color: colors.ink, marginTop: 32, marginBottom: 14 },
    sessionCard: { padding: spacing.lg, backgroundColor: colors.surface, borderRadius: 20, borderWidth: 1, borderColor: colors.line },
    chip: {
      fontSize: 12,
      fontWeight: "800",
      color: colors.primary,
      backgroundColor: colors.primarySoft,
      paddingVertical: 6,
      paddingHorizontal: 9,
      borderRadius: radii.pill,
    },
    cardTitle: { fontSize: 20, fontWeight: "800", color: colors.ink, marginTop: 20 },
    cardBody: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 8 },
    button: {
      minHeight: 44,
      marginTop: 22,
      padding: 14,
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      overflow: "hidden",
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    buttonText: { fontSize: 12, fontWeight: "800", color: colors.primaryInk },
    observationButton: {
      minHeight: 44,
      marginTop: 16,
      padding: 14,
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
      borderWidth: 1,
      borderRadius: radii.sm,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    observationText: { fontSize: 12, fontWeight: "800", color: colors.primary },
    suggestion: {
      flexDirection: "row",
      gap: 12,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      padding: spacing.md,
      borderRadius: radii.md,
      marginTop: 16,
    },
    suggestionContent: { flex: 1 },
    suggestionTitle: { fontSize: 14, fontWeight: "800", color: colors.ink, marginTop: 5 },
    setupButton: {
      minHeight: 44,
      marginTop: 16,
      padding: 15,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.sm,
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    setupText: { color: colors.ink, fontSize: 12, fontWeight: "800" },
  }),
);
