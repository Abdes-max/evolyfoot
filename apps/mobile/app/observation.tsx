import {
  buildDevelopmentPlan,
  canCompleteObservation,
  completeObservation,
  createObservationDraft,
  diagnosticCriteria,
  rateObservation,
  setObservationNote,
  summarizeDiagnostic,
  suggestAdjustmentFromObservation,
  togglePlayerSignal,
  type AdjustmentSuggestion,
  type DevelopmentWeek,
  type DiagnosticScores,
  type ObservationDraft,
  type ObservationEventType,
  type ObservationLevel,
  type ObservationReport,
  type PlayerReference,
} from "@evolyfoot/domain";
import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View, SafeAreaView } from "react-native";
import { AdjustmentCard } from "../components/adjustment-card";
import { useAuth } from "../lib/auth-context";
import { themedStyles } from "../lib/themed-styles";
import { SnackbarMessage } from "../components/snackbar";

// Diagnostic de démonstration, utilisé tant que l'éducateur connecté n'a pas encore fait le
// sien, pour dériver la semaine en cours de la même façon que plan.tsx et session.tsx.
const demoScores: DiagnosticScores = { availability: 3, scanning: 2, progression: 4, reactionAfterLoss: 1 };

const eventOptions: readonly { type: ObservationEventType; label: string }[] = [
  { type: "training", label: "Après une séance" },
  { type: "match", label: "Après un match" },
];

const levels: readonly { value: ObservationLevel; label: string }[] = [
  { value: "reinforce", label: "À renforcer" },
  { value: "progress", label: "En progrès" },
  { value: "achieved", label: "Acquis aujourd’hui" },
];

const levelText: Record<ObservationLevel, string> = {
  reinforce: "à renforcer",
  progress: "en progrès",
  achieved: "acquise aujourd’hui",
};

function eventTitle(type: ObservationEventType) {
  return type === "match" ? "Observation de match" : "Observation de séance";
}

function createDraft(type: ObservationEventType, players: readonly PlayerReference[]) {
  return createObservationDraft(type, eventTitle(type), players);
}

export default function ObservationScreen() {
  const { type, matchId, week } = useLocalSearchParams<{ type?: string; matchId?: string; week?: string }>();
  const { diagnosticScores, roster, saveObservation, getMatch, apiRequest } = useAuth();
  const initialEventType: ObservationEventType = type === "match" ? "match" : "training";
  // Un match préparé (voir /match) restreint la liste aux joueurs réellement alignés -- plus
  // pertinent que l'effectif complet pour se souvenir de qui a joué ce match précis. Le repli sur
  // des joueurs de démonstration (Lina, Noah, Sami) a été retiré : cet écran n'est plus jamais
  // atteignable sans être connecté, donc ce n'est plus "un visiteur anonyme voit une démo" mais
  // "un éducateur connecté voit de faux joueurs qui ne sont pas les siens" -- un vrai état vide
  // (voir plus bas) est plus honnête. Même correctif que côté web (observation-form.tsx).
  const [matchPlayers, setMatchPlayers] = useState<readonly PlayerReference[] | null>(null);
  const players = matchPlayers ?? roster;
  const [draft, setDraft] = useState<ObservationDraft>(() => createDraft(initialEventType, players));
  const [report, setReport] = useState<ObservationReport>();
  const [suggestion, setSuggestion] = useState<AdjustmentSuggestion>();
  const [saveError, setSaveError] = useState("");
  // Indicateurs MVP, comme côté web : durée depuis la première modification, et réponse à la
  // proposition d'ajustement transmise une fois l'observation enregistrée (l'enregistrement peut
  // se terminer après la réponse du coach).
  const startedAt = useRef<number | null>(null);
  const [savedId, setSavedId] = useState<string>();
  const [decision, setDecision] = useState<"accepted" | "declined" | null>();
  const complete = canCompleteObservation(draft);
  const remaining = diagnosticCriteria.length - draft.ratings.length;
  // Résolu depuis le diagnostic déjà enregistré (comme dans plan.tsx et session.tsx), avec repli
  // sur la démonstration tant que l'éducateur n'a pas encore fait le sien.
  const planWeeks = buildDevelopmentPlan(summarizeDiagnostic(diagnosticScores ?? demoScores)).weeks;
  const currentWeek: DevelopmentWeek = planWeeks[Number(week) - 1] ?? planWeeks[0];

  useEffect(() => {
    if (!matchId) {
      return;
    }
    let cancelled = false;
    (async () => {
      const result = await getMatch(matchId);
      if (cancelled || !result.ok || result.match.lineup.length === 0) {
        return;
      }
      const lineupPlayers = result.match.lineup.map((assignment) => ({ id: assignment.playerId, name: assignment.playerName }));
      setMatchPlayers(lineupPlayers);
      // Même garde que côté web : ne reconstruit le brouillon que si le coach n'a encore rien
      // saisi, ce chargement réseau pouvant se terminer après le début de l'interaction.
      setDraft((current) =>
        current.ratings.length === 0 && current.signals.length === 0 && !current.note ? createDraft(current.eventType, lineupPlayers) : current,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, getMatch]);

  useEffect(() => {
    if (savedId && decision !== undefined) {
      void apiRequest(`/api/observations/${savedId}/adjustment`, { method: "PUT", body: JSON.stringify({ decision }) });
    }
  }, [savedId, decision, apiRequest]);

  function editDraft(nextDraft: ObservationDraft) {
    startedAt.current ??= Date.now();
    setDraft(nextDraft);
    setReport(undefined);
    setSuggestion(undefined);
    setSavedId(undefined);
    setDecision(undefined);
    setSaveError("");
  }

  async function validateObservation() {
    if (!complete) return;

    const nextReport = completeObservation(draft);
    setReport(nextReport);
    setSuggestion(suggestAdjustmentFromObservation(nextReport, currentWeek));

    if (Platform.OS === "ios") {
      AccessibilityInfo.announceForAccessibility(`Observation validée. Tendance ${levelText[nextReport.summary.trend]}.`);
    }

    const entrySeconds = startedAt.current !== null ? Math.round((Date.now() - startedAt.current) / 1000) : undefined;
    const result = await saveObservation(draft, matchId, entrySeconds);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    startedAt.current = null;
    setSavedId(result.id);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <View style={styles.header}>
          <Text style={styles.headerStep}>OBSERVATION RAPIDE</Text>
          <Text style={styles.title}>Ce que tu as vu aujourd’hui.</Text>
          <Text style={styles.headerBody}>Garde une trace simple des comportements collectifs et des joueurs à retenir.</Text>
        </View>

        <View style={styles.intro}>
          <Text style={styles.step}>EN MOINS DE TROIS MINUTES</Text>
          <Text style={styles.sectionTitle}>Une lecture utile du terrain</Text>
          <Text style={styles.body}>Les quatre comportements donnent une tendance collective. Les joueurs restent facultatifs.</Text>
        </View>

        <Text style={styles.label}>Quel moment observes-tu ?</Text>
        <View style={styles.choiceRow}>
          {eventOptions.map((option) => {
            const selected = draft.eventType === option.type;
            return (
              <TouchableOpacity
                accessibilityLabel={option.label}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                hitSlop={8}
                key={option.type}
                onPress={() => editDraft(createDraft(option.type, players))}
                style={[styles.eventChoice, selected && styles.selectedChoice]}
              >
                <Text style={[styles.eventChoiceText, selected && styles.selectedChoiceText]}>{selected ? `${option.label} · sélectionné` : option.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.collectiveHeading}>
          <Text style={styles.step}>COLLECTIF</Text>
          <Text style={styles.sectionTitle}>Les comportements du groupe</Text>
        </View>
        {diagnosticCriteria.map((criterion) => {
          const selectedLevel = draft.ratings.find((rating) => rating.criterion === criterion.id)?.level;
          return (
            <View key={criterion.id} style={styles.card}>
              <Text style={styles.cardTitle}>{criterion.label}</Text>
              <Text style={styles.cardBody}>{criterion.description}</Text>
              <View style={styles.levels}>
                {levels.map((level) => {
                  const selected = selectedLevel === level.value;
                  return (
                    <TouchableOpacity
                      accessibilityLabel={`${criterion.label} : ${level.label}`}
                      accessibilityRole="button"
                      accessibilityState={{ selected }}
                      hitSlop={8}
                      key={level.value}
                      onPress={() => editDraft(rateObservation(draft, criterion.id, level.value))}
                      style={[styles.level, selected && styles.selectedChoice]}
                    >
                      <Text style={[styles.levelText, selected && styles.selectedChoiceText]}>{selected ? `${level.label} · sélectionné` : level.label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })}

        <View style={styles.players}>
          <Text style={styles.step}>FACULTATIF</Text>
          <Text style={styles.sectionTitle}>Joueurs à retenir</Text>
          <Text style={styles.body}>Un même joueur ne peut recevoir qu’un seul signal.</Text>
          {draft.players.length === 0 && (
            <View style={styles.playersEmpty}>
              <Text style={styles.playersEmptyText}>Aucun joueur dans ton effectif pour l’instant.</Text>
              <Link asChild href="/equipe">
                <TouchableOpacity accessibilityRole="button">
                  <Text style={styles.playersEmptyLink}>Ajouter mon effectif →</Text>
                </TouchableOpacity>
              </Link>
            </View>
          )}
          {draft.players.map((player) => {
            const signal = draft.signals.find((candidate) => candidate.playerId === player.id)?.kind;
            return (
              <View key={player.id} style={styles.playerRow}>
                <Text style={styles.playerName}>{player.name}</Text>
                <View style={styles.playerActions}>
                  <TouchableOpacity
                    accessibilityLabel={`Mettre ${player.name} en réussite à retenir`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: signal === "highlight" }}
                    hitSlop={8}
                    onPress={() => editDraft(togglePlayerSignal(draft, player, "highlight"))}
                    style={[styles.playerAction, signal === "highlight" && styles.highlight]}
                  >
                    <Text style={styles.playerActionText}>{signal === "highlight" ? "Réussite à retenir · sélectionné" : "Réussite à retenir"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    accessibilityLabel={`Signaler ${player.name} pour un accompagnement`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: signal === "support" }}
                    hitSlop={8}
                    onPress={() => editDraft(togglePlayerSignal(draft, player, "support"))}
                    style={[styles.playerAction, signal === "support" && styles.support]}
                  >
                    <Text style={styles.playerActionText}>{signal === "support" ? "À accompagner · sélectionné" : "À accompagner"}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            );
          })}
          <Text style={styles.label}>Une note si elle aide à te souvenir</Text>
          <TextInput
            accessibilityLabel="Une note si elle aide à te souvenir"
            maxLength={280}
            multiline
            onChangeText={(note) => editDraft(setObservationNote(draft, note))}
            placeholder="Un fait marquant, une situation à revoir…"
            style={styles.input}
            value={draft.note ?? ""}
          />
          <Text style={styles.counter}>{`${draft.note?.length ?? 0}/280 caractères`}</Text>
        </View>

        <TouchableOpacity
          accessibilityHint={
            complete
              ? "Valide et affiche la synthèse de l’observation."
              : `${remaining} comportement${remaining > 1 ? "s" : ""} reste${remaining > 1 ? "nt" : ""} à renseigner.`
          }
          accessibilityLabel="Valider l’observation"
          accessibilityRole="button"
          accessibilityState={{ disabled: !complete }}
          disabled={!complete}
          onPress={validateObservation}
          style={[styles.validate, !complete && styles.validateDisabled]}
        >
          <Text style={styles.validateText}>Valider l’observation →</Text>
        </TouchableOpacity>
        {!complete && (
          <Text style={styles.remaining}>{`${remaining} comportement${remaining > 1 ? "s" : ""} reste${remaining > 1 ? "nt" : ""} à renseigner.`}</Text>
        )}

        {report && (
          <View accessibilityLiveRegion="polite" style={styles.result}>
            <Text style={styles.step}>SYNTHÈSE EVOLY</Text>
            <Text style={styles.resultTitle}>{`Tendance ${levelText[report.summary.trend]}`}</Text>
            <Text style={styles.resultLabel}>Point fort</Text>
            <Text style={styles.resultValue}>{report.summary.strongest.label}</Text>
            <Text style={styles.resultLabel}>Priorité à renforcer</Text>
            <Text style={styles.resultValue}>{report.summary.weakest.label}</Text>
            <Text style={styles.resultLabel}>Joueurs signalés</Text>
            <Text
              style={styles.resultValue}
            >{`${report.signals.length} joueur${report.signals.length > 1 ? "s" : ""} signalé${report.signals.length > 1 ? "s" : ""}`}</Text>
            <SnackbarMessage kind="error" onShown={setSaveError} text={saveError} />
          </View>
        )}
        {suggestion && <AdjustmentCard onDecision={setDecision} suggestion={suggestion} />}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 50 },
    header: { padding: spacing.lg, backgroundColor: colors.primaryDark, borderWidth: 1, borderColor: colors.line, borderRadius: radii.lg, marginBottom: 20 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    headerStep: { fontSize: 12, fontWeight: "800", color: colors.muted, letterSpacing: 1.1 },
    title: { fontSize: 30, lineHeight: 36, color: colors.ink, marginTop: 12, fontFamily: fonts.display, textTransform: "uppercase" },
    body: { fontSize: 13, lineHeight: 20, color: colors.muted, marginTop: 7 },
    headerBody: { fontSize: 13, lineHeight: 20, color: colors.muted, marginTop: 7 },
    intro: { marginBottom: 20 },
    sectionTitle: { fontSize: 20, lineHeight: 26, fontWeight: "800", color: colors.ink, marginTop: 5 },
    label: { fontSize: 12, fontWeight: "800", color: colors.ink, marginBottom: 8, marginTop: 18 },
    choiceRow: { flexDirection: "row", gap: 8 },
    eventChoice: {
      flex: 1,
      minHeight: 44,
      minWidth: 44,
      alignItems: "center",
      justifyContent: "center",
      padding: 10,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    selectedChoice: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    eventChoiceText: { color: colors.muted, fontSize: 12, fontWeight: "800", textAlign: "center" },
    selectedChoiceText: { color: colors.primary },
    collectiveHeading: { marginTop: 28, marginBottom: 8 },
    card: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginTop: 10 },
    cardTitle: { fontSize: 16, fontWeight: "800", color: colors.ink },
    cardBody: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 5 },
    levels: { gap: 7, marginTop: 14 },
    level: {
      minHeight: 44,
      minWidth: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
    },
    levelText: { fontSize: 12, fontWeight: "800", color: colors.ink },
    players: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginTop: 24 },
    playersEmpty: { padding: 13, borderRadius: radii.sm, backgroundColor: colors.primarySoft, marginTop: 12 },
    playersEmptyText: { color: colors.ink, fontSize: 12 },
    playersEmptyLink: { color: colors.primary, fontSize: 12, fontWeight: "800", marginTop: 6 },
    playerRow: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12, marginTop: 12 },
    playerName: { fontSize: 14, fontWeight: "800", color: colors.ink },
    playerActions: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 9 },
    playerAction: {
      minHeight: 44,
      minWidth: 44,
      justifyContent: "center",
      paddingHorizontal: 10,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
    },
    playerActionText: { fontSize: 12, fontWeight: "800", color: colors.ink },
    highlight: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    support: { borderColor: colors.warn, backgroundColor: colors.warnSoft },
    input: {
      minHeight: 96,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.sm,
      backgroundColor: colors.paper,
      color: colors.ink,
      fontSize: 13,
      lineHeight: 19,
      padding: 12,
      textAlignVertical: "top",
    },
    counter: { color: colors.muted, fontSize: 12, marginTop: 6, textAlign: "right" },
    validate: {
      minHeight: 48,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      marginTop: 20,
      paddingHorizontal: 14,
    },
    validateDisabled: { opacity: 0.45 },
    validateText: { fontSize: 12, fontWeight: "800", color: colors.primaryInk },
    remaining: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 8, textAlign: "center" },
    result: { padding: spacing.lg, backgroundColor: colors.primarySoft, borderRadius: radii.md, marginTop: 20 },
    resultTitle: { color: colors.primary, fontSize: 22, fontWeight: "800", marginTop: 8 },
    resultLabel: { color: colors.muted, fontSize: 12, fontWeight: "800", letterSpacing: 0.8, marginTop: 16, textTransform: "uppercase" },
    resultValue: { color: colors.ink, fontSize: 14, fontWeight: "800", marginTop: 3 },
    saveError: { color: colors.danger, fontSize: 12, lineHeight: 16, marginTop: 14 },
  }),
);
