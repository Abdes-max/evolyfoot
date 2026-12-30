import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import {
  findProgramSession,
  findProgramSituation,
  activityCategoryLabels,
  activityKindLabel,
  findTrainingActivity,
  isActivityForBand,
  programBandOfSession,
  programSessionPlan,
  programSessionLabelNumber,
  programSource,
  programSubThemes,
  scheduleForSlot,
  seasonSessionBlocks,
  seasonSlotDate,
  situationKindLabels,
  sortTrainingDays,
  trainingActivityCatalogue,
  type TrainingSlotSchedule,
} from "@evolyfoot/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { DateTimeField } from "../../../components/date-time-field";
import { PlaceInput } from "../../../components/place-input";
import { SessionSettingsFields, type SessionSettings } from "../../../components/session-settings";
import { TacticalPlayer } from "../../../components/tactical-player";
import { useAuth } from "../../../lib/auth-context";
import { themedStyles } from "../../../lib/themed-styles";
import { PagePhoto } from "../../../components/page-photo";
import { PHOTO_TITLE_WIDTH, usePhotoHeaderHeight } from "../../../lib/photo-header";

// Durée écoulée depuis l’ouverture de l’écran (indicateur MVP), rien si elle n’a pas démarré.
function preparationSeconds(start: number | null): { preparationSeconds?: number } {
  return start === null ? {} : { preparationSeconds: Math.round((Date.now() - start) / 1000) };
}

const evaluationCount = {
  attack: ["Séquences de plus de 4 passes", "Déséquilibres provoqués", "Tirs", "Buts marqués"],
  defense: ["Ballons récupérés", "Déséquilibres concédés", "Tirs concédés", "Buts encaissés"],
} as const;

export default function ProgramSessionScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { number, semaine, creneau } = useLocalSearchParams<{ number: string; semaine?: string; creneau?: string }>();
  const { apiRequest, team } = useAuth();
  const session = findProgramSession(Number(number));
  const week = Number(semaine);
  const slot = Number(creneau);
  const preparable = Number.isInteger(week) && week >= 1 && week <= 36 && Number.isInteger(slot) && slot >= 0 && slot <= 3;
  const [meetingAt, setMeetingAt] = useState<Date | null>(null);
  const [location, setLocation] = useState("");
  // Créneau récurrent du jour de cette séance : l'heure et le lieu se règlent alors sur la saison uniquement.
  const [recurring, setRecurring] = useState<TrainingSlotSchedule | null>(null);
  // Durée et routine : celles du créneau, modifiables pour cette séance.
  const [settings, setSettings] = useState<SessionSettings>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  // Exercices de la séance (ceux du programme, ou ceux que le coach a choisis à leur place) et situation dont on choisit un autre.
  const [chosen, setChosen] = useState<string[]>(() => (session && session.type !== "evaluation" ? [...session.situations] : []));
  const [pickerIndex, setPickerIndex] = useState<number | null>(null);
  // Début de la préparation (ouverture de l'écran), pour l'indicateur « première séance en moins de 10 minutes ».
  const preparationStart = useRef<number | null>(null);
  useEffect(() => {
    preparationStart.current = Date.now();
  }, []);

  // Préremplit le rendez-vous (jour d'entraînement de la semaine, 18 h) et le dernier lieu utilisé.
  useEffect(() => {
    if (!preparable) return;
    let cancelled = false;
    (async () => {
      const [programResponse, sessionsResponse] = await Promise.all([apiRequest("/api/season-program"), apiRequest("/api/sessions?scope=season")]);
      const programBody = programResponse?.ok ? await programResponse.json().catch(() => null) : null;
      const sessionsBody = sessionsResponse?.ok ? await sessionsResponse.json().catch(() => null) : null;
      if (cancelled) return;
      const start = programBody?.program?.startDate ? new Date(`${programBody.program.startDate}T00:00:00`) : new Date();
      const proposed = seasonSlotDate(start, week, slot, team?.trainingDays ?? []);
      const schedule: TrainingSlotSchedule[] = programBody?.program?.schedule ?? [];
      const days = sortTrainingDays(team?.trainingDays ?? []);
      const entry = schedule.find((candidate) => candidate.day === (days[slot] ?? days[days.length - 1]));
      if (entry) {
        const { time, location: place } = scheduleForSlot(schedule, team?.trainingDays ?? [], slot);
        const [hours, minutes] = time.split(":").map(Number);
        proposed.setHours(hours ?? 18, minutes ?? 0, 0, 0);
        setMeetingAt(proposed);
        setRecurring(entry);
        setSettings({ durationMinutes: entry.durationMinutes, routine: entry.routine });
        if (place) {
          setLocation(place);
          return;
        }
      } else {
        setMeetingAt(proposed);
      }
      const sessions: { location: string | null; createdAt: string }[] = sessionsBody?.sessions ?? [];
      const last = [...sessions].filter((item) => item.location).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (last?.location) setLocation((current) => current || last.location!);
    })();
    return () => {
      cancelled = true;
    };
  }, [apiRequest, preparable, week, slot, team]);

  if (!session) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.muted}>Séance introuvable.</Text>
      </SafeAreaView>
    );
  }

  const title =
    session.type === "evaluation"
      ? `Évaluation collective · ${session.focus === "attack" ? "attaque" : "défense"}`
      : session.type === "recreational"
        ? "Séance récréative"
        : programSubThemes[session.subTheme].label;
  const programIds = session.type === "evaluation" ? [] : session.situations;
  const changedCount = chosen.filter((id, index) => id !== programIds[index]).length;

  const blocks = seasonSessionBlocks({
    sessionNumber: session.number,
    week: preparable ? week : 1,
    slot: preparable ? slot : 0,
    ...(chosen.length > 0 ? { activityIds: chosen } : {}),
    ...settings,
  });
  const routineBlocks = blocks.filter((block) => block.situation === null);
  const programMinutes = programSessionPlan(session.number)!.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);

  function choose(index: number, id: string) {
    setChosen((current) => current.map((value, position) => (position === index ? id : value)));
    setPickerIndex(null);
  }

  async function prepare() {
    setError("");
    if (!team) {
      setError("Crée d’abord ton équipe pour préparer une séance.");
      return;
    }
    if (!location.trim()) {
      setError("Indique le lieu de la séance.");
      return;
    }
    if (!meetingAt) return;
    setSaving(true);
    const response = await apiRequest("/api/season-program/sessions", {
      method: "POST",
      body: JSON.stringify({
        sessionNumber: session!.number,
        seasonWeek: week,
        slot,
        ageGroup: team.ageGroup,
        playerCount: team.playerCount,
        meetingAt: meetingAt.toISOString(),
        location,
        ...(settings.durationMinutes !== undefined ? { durationMinutes: settings.durationMinutes } : {}),
        ...(settings.routine ? { routine: settings.routine } : {}),
        ...(changedCount > 0 ? { activityIds: chosen } : {}),
        ...preparationSeconds(preparationStart.current),
      }),
    });
    const body = await response?.json().catch(() => null);
    setSaving(false);
    if (response?.ok && body?.session?.id) {
      router.replace(`/seance/${body.session.id}`);
      return;
    }
    setError(body?.error ?? "La séance n’a pas pu être préparée.");
  }

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]}>
        <Text style={styles.step}>SÉANCE TYPE {programSessionLabelNumber(session.number)}</Text>
        <Text style={styles.title}>{title}</Text>

        {changedCount > 0 ? (
          <Text style={styles.muted}>
            {changedCount} exercice{changedCount > 1 ? "s" : ""} changé{changedCount > 1 ? "s" : ""} : la séance préparée reprendra ce choix.
          </Text>
        ) : null}

        {preparable && meetingAt && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Préparer cette séance</Text>
            {recurring ? (
              <View style={styles.recurring}>
                <Text style={styles.recurringWhen}>
                  {meetingAt.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à {recurring.time}
                  {location ? ` · ${location}` : ""}
                </Text>
                <Text style={styles.recurringHint}>Créneau récurrent du {recurring.day.toLowerCase()} : il se modifie dans Ma saison, « Mes créneaux ».</Text>
              </View>
            ) : (
              <>
                <Text style={styles.label}>RENDEZ-VOUS</Text>
                <DateTimeField label="Rendez-vous" onChange={setMeetingAt} value={meetingAt} />
                <Text style={styles.label}>LIEU</Text>
                <PlaceInput onChange={setLocation} value={location} />
              </>
            )}
            <SessionSettingsFields onChange={setSettings} programMinutes={programMinutes} value={settings} />
            <TouchableOpacity accessibilityRole="button" disabled={saving} onPress={prepare} style={[styles.primary, saving && styles.disabled]}>
              <Text style={styles.primaryText}>{saving ? "Préparation…" : "Préparer cette séance"}</Text>
            </TouchableOpacity>
            {error ? (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            ) : null}
          </View>
        )}

        {routineBlocks.map((block) => {
          const activity = findTrainingActivity(block.activityId)!;
          return (
            <View key={activity.id} style={styles.card}>
              <Text style={styles.label}>
                ROUTINE · {activityKindLabel(activity).toUpperCase()} · {block.durationMinutes} MIN
              </Text>
              <Text style={styles.cardTitle}>{activity.title}</Text>
              <TacticalPlayer exercise={activity} label={`Schéma animé : ${activity.title}`} seed={activity.id} />
              <Text style={styles.body}>{activity.instruction}</Text>
              {activity.rules.map((rule) => (
                <Text key={rule} style={styles.muted}>
                  • {rule}
                </Text>
              ))}
            </View>
          );
        })}

        {session.type === "evaluation" ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Déroulé</Text>
            <Text style={styles.body}>
              Échauffement de 20 minutes, puis trois matchs de 20 minutes à 8 contre 8. Laisse jouer sans annoncer ce que tu observes.
            </Text>
            <Text style={styles.label}>À COMPTER PENDANT CHAQUE MATCH</Text>
            {evaluationCount[session.focus].map((item) => (
              <Text key={item} style={styles.body}>
                • {item}
              </Text>
            ))}
          </View>
        ) : (
          chosen.map((id, index) => {
            const activity = findTrainingActivity(id)!;
            const situation = id === programIds[index] ? findProgramSituation(id) : undefined;
            const planned = blocks.find((block) => block.situation === index);
            const alternatives = trainingActivityCatalogue.filter(
              (candidate) =>
                candidate.kind === activity.kind &&
                !candidate.skill &&
                candidate.id !== activity.id &&
                isActivityForBand(candidate.id, programBandOfSession(session.number)),
            );
            return (
              <View key={`${programIds[index]}-${index}`} style={[styles.card, !planned && styles.disabled]}>
                <Text style={styles.label}>
                  {index + 1}.{" "}
                  {situation
                    ? `${situationKindLabels[situation.kind].toUpperCase()} · ${situation.sequences.count} × ${situation.sequences.minutes} MIN · ${situation.fieldSize}`
                    : activity.fieldSize.toUpperCase()}
                  {planned ? (preparable ? ` · ${planned.durationMinutes} MIN PRÉVUES` : "") : " · RETIRÉE POUR TENIR LA DURÉE CHOISIE"}
                </Text>
                <Text style={styles.cardTitle}>{activity.title}</Text>
                {activity.category ? <Text style={styles.categoryTag}>{activityCategoryLabels[activity.category]}</Text> : null}
                <TacticalPlayer exercise={activity} label={`Schéma tactique animé : ${activity.title}`} seed={activity.id} />
                <Text style={styles.body}>{activity.instruction}</Text>
                {activity.rules.map((rule) => (
                  <Text key={rule} style={styles.muted}>
                    • {rule}
                  </Text>
                ))}
                {situation?.variation ? <Text style={styles.muted}>Variante : {situation.variation}</Text> : null}
                <View style={styles.actions}>
                  <TouchableOpacity accessibilityRole="button" onPress={() => setPickerIndex(pickerIndex === index ? null : index)} style={styles.action}>
                    <Text style={styles.actionText}>{pickerIndex === index ? "Fermer la liste" : "Changer l’exercice"}</Text>
                  </TouchableOpacity>
                  {id !== programIds[index] ? (
                    <TouchableOpacity accessibilityRole="button" onPress={() => choose(index, programIds[index]!)} style={styles.action}>
                      <Text style={styles.actionText}>Remettre celui du programme</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
                {pickerIndex === index ? (
                  <ScrollView nestedScrollEnabled style={styles.picker}>
                    {alternatives.map((candidate) => (
                      <TouchableOpacity accessibilityRole="button" key={candidate.id} onPress={() => choose(index, candidate.id)} style={styles.pickerRow}>
                        <Text style={styles.body}>
                          {candidate.category ? `${candidate.title} (${activityCategoryLabels[candidate.category]})` : candidate.title}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
            );
          })
        )}
        <Text style={styles.muted}>{programSource}.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    recurring: { gap: 4, padding: spacing.md, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
    recurringWhen: { color: colors.ink, fontSize: 15, fontWeight: "800" },
    recurringHint: { color: colors.muted, fontSize: 12 },
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 48 },
    back: { fontSize: 12, fontWeight: "800", color: colors.primary, marginBottom: 14 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    title: {
      maxWidth: PHOTO_TITLE_WIDTH,
      fontSize: 26,
      color: colors.ink,
      marginTop: 10,
      marginBottom: 16,
      fontFamily: fonts.display,
      textTransform: "uppercase",
    },
    card: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginBottom: 12, gap: 6 },
    cardTitle: { fontSize: 15, fontWeight: "800", color: colors.ink },
    label: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 0.6, marginTop: 6 },
    body: { fontSize: 13, lineHeight: 19, color: colors.ink },
    muted: { fontSize: 12, lineHeight: 16, color: colors.muted },
    error: { fontSize: 12, fontWeight: "700", color: colors.danger },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    action: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
    actionText: { fontSize: 12, fontWeight: "800", color: colors.ink },
    primary: { minHeight: 52, marginTop: 10, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, backgroundColor: colors.primary },
    primaryText: { fontSize: 15, fontWeight: "800", color: colors.primaryInk },
    disabled: { opacity: 0.5 },
    categoryTag: {
      alignSelf: "flex-start",
      color: colors.primary,
      fontSize: 12,
      fontWeight: "800",
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: radii.pill,
      paddingHorizontal: 8,
      paddingVertical: 2,
    },
    picker: { maxHeight: 260, borderWidth: 1, borderColor: colors.line, borderRadius: radii.sm, backgroundColor: colors.paper },
    pickerRow: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  }),
);
