import {
  convocationFeedback,
  activityKindLabel,
  adjustBlockDuration,
  buildDevelopmentPlan,
  canReplaceSessionActivity,
  canValidateSession,
  concernedPlayers,
  currentCycleWeek,
  demoTeam,
  diagramTargets,
  explainTrainingSession,
  generateTrainingSession,
  getSessionDuration,
  moveSessionBlock,
  rehydrateTrainingSession,
  removeSkillBlock,
  replaceSessionActivity,
  sessionDurationError,
  suggestedMeetingAt,
  summarizeDiagnostic,
  type AttendanceEntry,
  type DiagnosticScores,
  type PlayerSelection,
} from "@evolyfoot/domain";
import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import { Link, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { TacticalDiagramView } from "../components/tactical-diagram";
import { SessionTools } from "../components/session-tools";
import { TacticalPlayer } from "../components/tactical-player";
import { DateTimeField } from "../components/date-time-field";
import { PlaceInput } from "../components/place-input";
import { AttendanceValidation } from "../components/attendance-validation";
import { TrainingResponses } from "../components/training-responses";
import { CancelledBanner } from "../components/cancel-event-panel";
import { useAuth } from "../lib/auth-context";
import { sessionHtml, sharePdf } from "../lib/pdf-export";
import { themedStyles } from "../lib/themed-styles";

// Diagnostic et équipe de démonstration, utilisés tant que l'éducateur connecté n'a pas encore
// fait son diagnostic ou son équipe (mobile est entièrement protégé par connexion -- voir
// _layout.tsx -- donc jamais utilisé pour un visiteur anonyme).
const demoScores: DiagnosticScores = { availability: 3, scanning: 2, progression: 4, reactionAfterLoss: 1 };

function clampSearchNumber(value: string | undefined, min: number, max: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= min && parsed <= max ? parsed : min;
}

function tomorrowEvening(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  date.setHours(18, 0, 0, 0);
  return date.toISOString();
}

function meetingLabel(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
}

// Durée de préparation, lue à l'enregistrement (jamais pendant le rendu).
function secondsSince(start: number): number {
  return Math.round((Date.now() - start) / 1000);
}

export default function SessionScreen() {
  const { team, diagnosticScores, roster, saveTrainingSession, listSessions, listPersonalExercises, getPlayStyle, apiRequest } = useAuth();
  const params = useLocalSearchParams<{ week?: string; slot?: string }>();
  const weekNumber = clampSearchNumber(params.week, 1, 4);
  const slot = clampSearchNumber(params.slot, 0, 4);
  const plan = buildDevelopmentPlan(summarizeDiagnostic(diagnosticScores ?? demoScores));
  const week = plan.weeks[weekNumber - 1] ?? plan.weeks[0];
  const [variant, setVariant] = useState(0);
  const [now] = useState(() => Date.now());
  // Un seul schéma animé à la fois, pour ne pas faire tourner une animation par exercice.
  const [animatedBlockId, setAnimatedBlockId] = useState<string | null>(null);
  const [playStyle, setPlayStyle] = useState<string | null>(null);
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [meetingAt, setMeetingAt] = useState(tomorrowEvening);
  // Début de la préparation (ouverture de l'écran), pour l'indicateur « première séance en moins de 10 minutes ».
  const preparationStart = useRef<number | null>(null);
  useEffect(() => {
    preparationStart.current = Date.now();
  }, []);
  const [absentPlayerIds, setAbsentPlayerIds] = useState<ReadonlySet<string>>(new Set());
  // Lieu tel que saisi, et tel qu'enregistré : la convocation reprend le lieu enregistré, on
  // enregistre donc la saisie avant chaque envoi.
  const [location, setLocation] = useState("");
  const [savedLocation, setSavedLocation] = useState("");
  const [savedId, setSavedId] = useState<string | null>(null);
  // Convocation et réponses des joueurs (voir TrainingResponses).
  const [convokedAt, setConvokedAt] = useState<string | null>(null);
  const [attendance, setAttendance] = useState<readonly AttendanceEntry[] | undefined>(undefined);
  const [convoking, setConvoking] = useState(false);
  const [convocationStatus, setConvocationStatus] = useState("");
  // Annulation : date et raison une fois annulé, message facultatif saisi avant d'annuler.
  const [cancelledAt, setCancelledAt] = useState<string | null>(null);
  const [cancellationNote, setCancellationNote] = useState<string | null>(null);
  const [cancelNote, setCancelNote] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelStatus, setCancelStatus] = useState("");
  // Joueurs des entraînements (réglage des convocations) : présence et réponses ne portent que sur eux.
  const [trainingPlayerIds, setTrainingPlayerIds] = useState<PlayerSelection>(null);
  const trainingRoster = concernedPlayers(roster, trainingPlayerIds);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await apiRequest("/api/team/convocations");
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (!cancelled) setTrainingPlayerIds(body?.settings?.playerIds ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [apiRequest]);
  // Le diagnostic et l'équipe déjà enregistrés (s'ils existent) sont résolus avant que cet écran
  // ne soit atteignable -- voir AuthContext.login -- donc un état paresseux suffit, comme pour le
  // diagnostic dans diagnostic.tsx.
  const [session, setSession] = useState(() => {
    return generateTrainingSession(week, team?.ageGroup ?? demoTeam.ageGroup, team?.playerCount ?? demoTeam.playerCount, slot);
  });
  const explanation = explainTrainingSession(session, week, playStyle);

  useEffect(() => {
    let cancelled = false;
    getPlayStyle().then((style) => {
      if (!cancelled) {
        setPlayStyle(style);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [getPlayStyle]);
  const capturesAttendance = !alreadySaved && trainingRoster.length > 0;

  // Une séance déjà enregistrée sur ce créneau est rouverte telle quelle ; sinon le rendez-vous est
  // proposé sur le prochain jour d'entraînement.
  useEffect(() => {
    let cancelled = false;

    Promise.all([listSessions(), listPersonalExercises()]).then(([sessions, personalExercises]) => {
      if (cancelled) {
        return;
      }
      const saved = sessions.find((candidate) => candidate.weekNumber === weekNumber && candidate.slot === slot);
      const restored = saved ? rehydrateTrainingSession(saved, personalExercises) : null;
      if (saved && restored) {
        setSession(restored);
        setAlreadySaved(true);
        setSavedId(saved.id);
        const savedState = saved as typeof saved & {
          convokedAt?: string | null;
          attendance?: readonly AttendanceEntry[];
          cancelledAt?: string | null;
          cancellationNote?: string | null;
        };
        setConvokedAt(savedState.convokedAt ?? null);
        setCancelledAt(savedState.cancelledAt ?? null);
        setCancellationNote(savedState.cancellationNote ?? null);
        setAttendance(savedState.attendance);
        setLocation(saved.location ?? "");
        setSavedLocation(saved.location ?? "");
        if (saved.meetingAt) {
          setMeetingAt(saved.meetingAt);
        }
        return;
      }
      const days = team?.trainingDays ?? [];
      const suggested = suggestedMeetingAt(days[slot], weekNumber, currentCycleWeek(sessions, days.length), new Date());
      if (suggested) {
        setMeetingAt(suggested);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [listPersonalExercises, listSessions, slot, team, weekNumber]);

  function proposeAnotherSession() {
    const nextVariant = variant + 1;
    setVariant(nextVariant);
    editSession(generateTrainingSession(week, session.ageGroup, session.playerCount, slot, nextVariant));
  }

  function toggleAttendance(playerId: string) {
    setAbsentPlayerIds((current) => {
      const next = new Set(current);
      if (next.has(playerId)) {
        next.delete(playerId);
      } else {
        next.add(playerId);
      }
      return next;
    });
  }
  const [validationStatus, setValidationStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const duration = getSessionDuration(session);
  const canValidate = canValidateSession(session);

  function editSession(nextSession: typeof session) {
    setSession(nextSession);
    setValidationStatus("");
    setSaveError("");
  }

  async function validateSession() {
    setSaveError("");
    setSaving(true);
    const attendance: AttendanceEntry[] = capturesAttendance
      ? trainingRoster.map((player) => ({ playerId: player.id, playerName: player.name, present: !absentPlayerIds.has(player.id) }))
      : [];
    const result = await saveTrainingSession(session, {
      weekNumber,
      slot,
      meetingAt,
      attendance,
      ...(preparationStart.current !== null ? { preparationSeconds: secondsSince(preparationStart.current) } : {}),
    });
    if (result.ok) {
      setSavedId(result.id);
    }
    const locationError = result.ok ? await saveLocation(result.id) : null;
    setSaving(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    if (locationError) {
      setSaveError(locationError);
    }
    setValidationStatus("Séance prête");
  }

  // `null` si le lieu est enregistré (ou inchangé), sinon le message d'erreur.
  async function saveLocation(id: string): Promise<string | null> {
    const next = location.trim();
    if (next === savedLocation.trim()) {
      return null;
    }
    const response = await apiRequest(`/api/sessions/${encodeURIComponent(id)}/details`, { method: "PATCH", body: JSON.stringify({ location: next || null }) });
    if (!response?.ok) {
      return "Le lieu n’a pas été enregistré.";
    }
    setSavedLocation(next);
    return null;
  }

  // Annule l'entraînement : les joueurs concernés reçoivent un message (avec la raison, si elle est donnée).
  async function cancelTraining() {
    if (!savedId) return;
    setCancelling(true);
    setCancelStatus("");
    const response = await apiRequest(`/api/sessions/${encodeURIComponent(savedId)}/cancel`, { method: "POST", body: JSON.stringify({ note: cancelNote }) });
    const body = await response?.json().catch(() => null);
    setCancelling(false);
    if (!response?.ok) {
      setCancelStatus(typeof body?.error === "string" ? body.error : "L’annulation a échoué, réessaie.");
      return;
    }
    setCancelledAt(new Date().toISOString());
    setCancellationNote(cancelNote.trim() || null);
    setCancelOpen(false);
    setCancelStatus(
      body.sentCount > 0
        ? `Entraînement annulé : ${body.sentCount} joueur${body.sentCount > 1 ? "s" : ""} prévenu${body.sentCount > 1 ? "s" : ""}.`
        : "Entraînement annulé. Aucun message envoyé : la convocation n’était pas partie.",
    );
  }

  // Rétablit l'entraînement, sans nouveau message.
  async function restoreTraining() {
    if (!savedId) return;
    setCancelling(true);
    setCancelStatus("");
    const response = await apiRequest(`/api/sessions/${encodeURIComponent(savedId)}/cancel`, { method: "DELETE" });
    setCancelling(false);
    if (!response?.ok) {
      setCancelStatus("Le rétablissement a échoué, réessaie.");
      return;
    }
    setCancelledAt(null);
    setCancellationNote(null);
    setCancelNote("");
    setCancelStatus("Entraînement rétabli. Renvoie la convocation pour en informer les joueurs.");
  }

  async function sendConvocation() {
    if (!savedId) {
      return;
    }
    setConvoking(true);
    setConvocationStatus("");
    const locationError = await saveLocation(savedId);
    if (locationError) {
      setConvoking(false);
      setConvocationStatus(locationError);
      return;
    }
    const response = await apiRequest(`/api/sessions/${encodeURIComponent(savedId)}/convoke`, { method: "POST" });
    const body = await response?.json().catch(() => null);
    setConvoking(false);
    if (!response?.ok) {
      setConvocationStatus(typeof body?.error === "string" ? body.error : "La convocation n’est pas partie, réessayez.");
      return;
    }
    setConvocationStatus(convocationFeedback(body.sentCount, body.emailCount));
    // Relit la séance : date d'envoi et présences par défaut posées par le serveur.
    const refreshed = await apiRequest(`/api/sessions/${encodeURIComponent(savedId)}`);
    const refreshedBody = refreshed?.ok ? await refreshed.json().catch(() => null) : null;
    setConvokedAt(refreshedBody?.session?.convokedAt ?? new Date().toISOString());
    setAttendance(refreshedBody?.session?.attendance);
  }

  function confirmConvocation() {
    if (location.trim()) {
      void sendConvocation();
      return;
    }
    Alert.alert("Aucun lieu renseigné", "La convocation partira sans lieu. Envoyer quand même ?", [
      { text: "Ajouter le lieu", style: "cancel" },
      { text: "Envoyer", onPress: () => void sendConvocation() },
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.page}>
        <Text style={styles.step}>
          SÉANCE {slot + 1} · SEMAINE {weekNumber}
        </Text>
        <Text style={styles.title}>{alreadySaved ? "Ta séance." : "Prépare ta séance."}</Text>
        <Text style={styles.body}>{session.intention}</Text>

        {!alreadySaved && (
          <View style={styles.why}>
            <Text style={styles.summaryLabel}>POURQUOI CETTE SÉANCE</Text>
            <Text style={styles.detailText}>{explanation.summary}</Text>
            {explanation.styleNote ? <Text style={styles.detailText}>{explanation.styleNote}</Text> : null}
            <TouchableOpacity accessibilityRole="button" hitSlop={8} onPress={proposeAnotherSession} style={styles.action}>
              <Text style={styles.actionText}>Proposer une autre séance</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={styles.summary}>
          <View>
            <Text style={styles.summaryLabel}>DÉROULÉ MODULABLE</Text>
            <Text style={styles.summaryTitle}>{session.title}</Text>
            <Text style={styles.summaryTheme}>
              {session.theme} · {session.playerCount} joueurs
            </Text>
          </View>
          <Text accessibilityLabel={`Durée totale : ${duration} minutes`} accessibilityLiveRegion="polite" style={styles.duration}>
            {duration} min
          </Text>
        </View>

        <SessionTools onChange={editSession} session={session} />

        {session.blocks.map((block, index) => {
          const canReplace = canReplaceSessionActivity(session, index);
          return (
            <View style={styles.card} key={block.id}>
              <View style={styles.cardHeading}>
                <View style={styles.cardTitleWrap}>
                  <Text style={styles.blockNumber}>{index + 1}</Text>
                  <View style={styles.cardContent}>
                    <Text style={styles.kind}>{activityKindLabel(block.activity)}</Text>
                    <Text style={styles.cardTitle}>{block.activity.title}</Text>
                  </View>
                </View>
                <Text style={styles.blockDuration}>{block.durationMinutes} min</Text>
              </View>
              <Text style={styles.objective}>{block.activity.objective}</Text>
              {block.activity.photo ? null : animatedBlockId === block.id ? (
                <TacticalPlayer exercise={block.activity} label={`Schéma tactique animé : ${block.activity.title}`} seed={block.activity.id} />
              ) : (
                <TacticalDiagramView
                  diagram={block.activity.diagram}
                  targets={diagramTargets(block.activity)}
                  label={`Schéma tactique : ${block.activity.title}`}
                />
              )}
              {block.activity.photo ? null : (
                <TouchableOpacity accessibilityRole="button" hitSlop={6} onPress={() => setAnimatedBlockId(animatedBlockId === block.id ? null : block.id)}>
                  <Text style={styles.animateLink}>{animatedBlockId === block.id ? "Revenir au schéma fixe" : "▶ Animer le schéma"}</Text>
                </TouchableOpacity>
              )}
              <View style={styles.details}>
                <Text style={styles.detailLabel}>ORGANISATION</Text>
                <Text style={styles.detailText}>{block.activity.organization}</Text>
                <Text style={styles.detailLabel}>CONSIGNE</Text>
                <Text style={styles.detailText}>{block.activity.instruction}</Text>
                <Text style={styles.detailLabel}>À OBSERVER</Text>
                <Text style={styles.detailText}>{block.activity.observable}</Text>
              </View>
              <View style={styles.actions}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Retirer 5 minutes"
                  hitSlop={8}
                  onPress={() => editSession(adjustBlockDuration(session, index, -5))}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>− 5 min</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Ajouter 5 minutes"
                  hitSlop={8}
                  onPress={() => editSession(adjustBlockDuration(session, index, 5))}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>+ 5 min</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Monter"
                  hitSlop={8}
                  disabled={index === 0}
                  onPress={() => editSession(moveSessionBlock(session, index, index - 1))}
                  style={[styles.action, index === 0 && styles.actionDisabled]}
                >
                  <Text style={styles.actionText}>Monter</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Descendre"
                  hitSlop={8}
                  disabled={index === session.blocks.length - 1}
                  onPress={() => editSession(moveSessionBlock(session, index, index + 1))}
                  style={[styles.action, index === session.blocks.length - 1 && styles.actionDisabled]}
                >
                  <Text style={styles.actionText}>Descendre</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Remplacer la situation"
                  accessibilityHint={canReplace ? "Affiche une autre situation compatible." : "Aucune autre situation compatible pour ce bloc."}
                  disabled={!canReplace}
                  hitSlop={8}
                  onPress={() => editSession(replaceSessionActivity(session, index))}
                  style={[styles.action, !canReplace && styles.actionDisabled]}
                >
                  <Text style={styles.actionText}>Remplacer</Text>
                </TouchableOpacity>
                {block.activity.skill ? (
                  <TouchableOpacity
                    accessibilityLabel={`Retirer ${block.activity.title}`}
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => editSession(removeSkillBlock(session, block.id))}
                    style={styles.action}
                  >
                    <Text style={styles.actionText}>Retirer</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          );
        })}

        <View style={styles.card}>
          <Text style={styles.summaryLabel}>RENDEZ-VOUS</Text>
          <DateTimeField label="Rendez-vous" onChange={(value) => setMeetingAt(value.toISOString())} value={new Date(meetingAt)} />
        </View>

        <View style={styles.card}>
          <Text style={styles.summaryLabel}>LIEU</Text>
          <PlaceInput onChange={setLocation} value={location} />
        </View>

        {capturesAttendance && (
          <View style={styles.card}>
            <Text style={styles.summaryLabel}>PRÉSENCE · TOUCHE LES ABSENTS</Text>
            {trainingRoster.map((player) => {
              const absent = absentPlayerIds.has(player.id);
              return (
                <TouchableOpacity
                  accessibilityLabel={`${player.name} : ${absent ? "absent" : "présent"}`}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: !absent }}
                  key={player.id}
                  onPress={() => toggleAttendance(player.id)}
                  style={styles.attendanceRow}
                >
                  <Text style={styles.cardTitle}>{player.name}</Text>
                  <Text style={absent ? styles.warning : styles.actionText}>{absent ? "Absent" : "Présent"}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        )}

        <TouchableOpacity
          accessibilityRole="button"
          hitSlop={8}
          onPress={async () => {
            const result = await sharePdf(sessionHtml(session, meetingLabel(meetingAt), team?.logo), session.title);
            if (!result.ok) {
              Alert.alert(result.error);
            }
          }}
          style={styles.action}
        >
          <Text style={styles.actionText}>Exporter la séance en PDF</Text>
        </TouchableOpacity>

        {!canValidate && <Text style={styles.warning}>{sessionDurationError}</Text>}
        {saveError ? <Text style={styles.warning}>{saveError}</Text> : null}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Valider cette séance"
          disabled={!canValidate || saving}
          onPress={validateSession}
          style={[styles.validate, (!canValidate || saving) && styles.validateDisabled]}
        >
          <Text style={styles.validateText}>{saving ? "Enregistrement…" : "Valider cette séance →"}</Text>
        </TouchableOpacity>
        <Text accessibilityLiveRegion="polite" accessibilityRole="alert" style={styles.status}>
          {validationStatus}
        </Text>
        {savedId && (
          <View style={styles.card}>
            <Text style={styles.summaryLabel}>{cancelledAt ? "ANNULATION" : "CONVOCATION"}</Text>
            <Text style={styles.detailText}>{[meetingLabel(meetingAt), location.trim() || null].filter(Boolean).join(" — ")}</Text>
            {/* Annulé : ni convocation, ni présents / absents. */}
            {cancelledAt ? (
              <CancelledBanner label="ANNULÉE" note={cancellationNote} />
            ) : (
              <>
                <TrainingResponses attendance={attendance} convokedAt={convokedAt} roster={trainingRoster} />
                {new Date(meetingAt).getTime() <= now ? (
                  <AttendanceValidation
                    attendance={attendance}
                    onSaved={(body) => setAttendance((body.session as { attendance?: readonly AttendanceEntry[] } | undefined)?.attendance)}
                    players={trainingRoster}
                    url={`/api/sessions/${encodeURIComponent(savedId)}/attendance`}
                  />
                ) : null}
                <TouchableOpacity
                  accessibilityRole="button"
                  disabled={convoking}
                  onPress={confirmConvocation}
                  style={[styles.validate, convoking && styles.validateDisabled]}
                >
                  <Text style={styles.validateText}>{convoking ? "Envoi…" : convokedAt ? "Renvoyer la convocation" : "Envoyer la convocation maintenant"}</Text>
                </TouchableOpacity>
                <Text style={styles.detailText}>Envoyée à tout l’effectif dans la messagerie, avec le rendez-vous et le lieu.</Text>
                {convocationStatus ? (
                  <Text accessibilityLiveRegion="polite" style={styles.status}>
                    {convocationStatus}
                  </Text>
                ) : null}
              </>
            )}
            <View style={styles.cancelBox}>
              {cancelledAt ? (
                <>
                  <TouchableOpacity accessibilityRole="button" disabled={cancelling} onPress={() => void restoreTraining()} style={styles.cancelButton}>
                    <Text style={styles.cancelButtonText}>{cancelling ? "…" : "Rétablir l’entraînement"}</Text>
                  </TouchableOpacity>
                </>
              ) : cancelOpen ? (
                <>
                  <Text style={styles.summaryLabel}>MESSAGE AUX JOUEURS (FACULTATIF)</Text>
                  <TextInput
                    accessibilityLabel="Message aux joueurs"
                    maxLength={300}
                    multiline
                    onChangeText={setCancelNote}
                    placeholder="Ex. Terrain impraticable, on se retrouve jeudi."
                    placeholderTextColor={colors.muted}
                    style={styles.cancelInput}
                    value={cancelNote}
                  />
                  <Text style={styles.detailText}>Les joueurs concernés reçoivent un message d’annulation.</Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={cancelling}
                    onPress={() => void cancelTraining()}
                    style={[styles.cancelButton, styles.cancelConfirm]}
                  >
                    <Text style={styles.cancelConfirmText}>{cancelling ? "Annulation…" : "Confirmer l’annulation"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" disabled={cancelling} onPress={() => setCancelOpen(false)} style={styles.cancelButton}>
                    <Text style={styles.cancelButtonText}>Garder l’entraînement</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <TouchableOpacity accessibilityRole="button" onPress={() => setCancelOpen(true)} style={styles.cancelButton}>
                  <Text style={styles.cancelButtonText}>Annuler l’entraînement</Text>
                </TouchableOpacity>
              )}
              {cancelStatus ? (
                <Text accessibilityLiveRegion="polite" style={styles.status}>
                  {cancelStatus}
                </Text>
              ) : null}
            </View>
          </View>
        )}
        {validationStatus && (
          <Link href={`/observation?type=training&week=${weekNumber}`} asChild>
            <TouchableOpacity accessibilityRole="button" style={styles.observationLink}>
              <Text style={styles.observationLinkText}>Observer cette séance →</Text>
            </TouchableOpacity>
          </Link>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    animateLink: { fontSize: 12, fontWeight: "800", color: colors.primary, marginBottom: 10 },
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 50 },
    why: {
      gap: 8,
      padding: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primary,
      marginBottom: 16,
    },
    attendanceRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      minHeight: 44,
      borderBottomWidth: 1,
      borderBottomColor: colors.line,
    },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    title: { fontSize: 30, color: colors.ink, marginTop: 10, fontFamily: fonts.display, textTransform: "uppercase" },
    body: { fontSize: 13, lineHeight: 20, color: colors.muted, marginTop: 8, marginBottom: 24 },
    summary: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 16,
      padding: spacing.md,
      backgroundColor: colors.primarySoft,
      borderRadius: radii.md,
      marginBottom: 16,
    },
    summaryLabel: { fontSize: 12, letterSpacing: 1, fontWeight: "800", color: colors.primary },
    summaryTitle: { fontSize: 16, fontWeight: "800", color: colors.ink, marginTop: 5 },
    summaryTheme: { fontSize: 12, color: colors.muted, marginTop: 4 },
    duration: { fontSize: 18, fontWeight: "800", color: colors.primary },
    card: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
    cardHeading: { flexDirection: "row", justifyContent: "space-between", gap: 10 },
    cardTitleWrap: { flex: 1, flexDirection: "row", gap: 10 },
    blockNumber: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.primarySoft,
      color: colors.primary,
      fontSize: 12,
      fontWeight: "800",
      textAlign: "center",
      textAlignVertical: "center",
    },
    cardContent: { flex: 1 },
    kind: { fontSize: 12, fontWeight: "800", color: colors.primary, textTransform: "uppercase" },
    cardTitle: { fontSize: 14, lineHeight: 19, fontWeight: "800", color: colors.ink, marginTop: 3 },
    blockDuration: { fontSize: 12, fontWeight: "800", color: colors.ink },
    objective: { fontSize: 12, lineHeight: 16, color: colors.muted, marginTop: 12 },
    details: { marginTop: 12, padding: 12, backgroundColor: colors.paper, borderRadius: radii.sm },
    detailLabel: { fontSize: 12, fontWeight: "800", color: colors.primary, marginTop: 6 },
    detailText: { fontSize: 12, lineHeight: 15, color: colors.muted, marginTop: 3 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 14 },
    action: {
      minHeight: 44,
      minWidth: 44,
      justifyContent: "center",
      alignItems: "center",
      paddingHorizontal: 10,
      paddingVertical: 8,
      backgroundColor: colors.paper,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
    },
    actionDisabled: { opacity: 0.4 },
    actionText: { fontSize: 12, fontWeight: "800", color: colors.ink },
    warning: { fontSize: 12, lineHeight: 18, color: colors.danger, marginTop: 8, marginBottom: 12 },
    validate: {
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
      marginTop: 8,
      padding: 15,
    },
    validateDisabled: { opacity: 0.45 },
    cancelBox: { gap: 8, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.line },
    cancelState: { color: colors.danger, fontSize: 13, fontWeight: "800" },
    cancelButton: {
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
    },
    cancelButtonText: { color: colors.ink, fontSize: 12, fontWeight: "800" },
    cancelConfirm: { borderColor: colors.danger, backgroundColor: colors.danger },
    cancelConfirmText: { color: "#fff", fontSize: 12, fontWeight: "900" },
    cancelInput: {
      minHeight: 70,
      textAlignVertical: "top",
      padding: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.paper,
      color: colors.ink,
    },
    validateText: { fontSize: 12, fontWeight: "800", color: colors.primaryInk },
    status: { minHeight: 18, fontSize: 12, fontWeight: "800", color: colors.primary, marginTop: 12, textAlign: "center" },
    observationLink: {
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: radii.sm,
      marginTop: 12,
      paddingHorizontal: 14,
      backgroundColor: colors.primarySoft,
    },
    observationLinkText: { fontSize: 12, fontWeight: "800", color: colors.primary },
  }),
);
