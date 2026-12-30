import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import {
  activityKindLabel,
  canReplaceSessionActivity,
  guidedSeasonCycle,
  moveSessionBlock,
  rehydrateTrainingSession,
  removeSkillBlock,
  replaceSessionActivity,
  seasonSessionStatus,
  seasonSessionStatusLabels,
  type AttendanceEntry,
  type PersonalExercise,
  type SavedTrainingSession,
  type TrainingSession,
} from "@evolyfoot/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { SafeAreaView, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CancelEventPanel, CancelledBanner } from "../../components/cancel-event-panel";
import { SavedSessionDetails } from "../../components/saved-session-details";
import { SessionTools } from "../../components/session-tools";
import { TacticalPlayer } from "../../components/tactical-player";
import { useAuth } from "../../lib/auth-context";
import { themedStyles } from "../../lib/themed-styles";
import { PagePhoto } from "../../components/page-photo";
import { PHOTO_TITLE_WIDTH, usePhotoHeaderHeight } from "../../lib/photo-header";

interface Detail {
  session: TrainingSession;
  meetingAt: string | null;
  location: string | null;
  cancelledAt: string | null;
  cancellationNote: string | null;
  description: string | null;
  weekNumber: number;
  slot: number;
  guidedSeason: boolean;
  convokedAt: string | null;
  attendance: readonly AttendanceEntry[] | undefined;
}

function meetingLabel(iso: string): string {
  const date = new Date(iso);
  return `${date.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })} à ${date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

// Détail d'une séance préparée : statut, rendez-vous et situations avec leur animation, comme pendant la préparation.
// Le mode chronomètre se lance d'ici, plutôt que d'ouvrir directement le terrain.
export default function SeanceDetailScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { apiRequest, listPersonalExercises } = useAuth();
  const [detail, setDetail] = useState<Detail | null | undefined>(undefined);
  const [now] = useState(() => Date.now());
  const [personalExercises, setPersonalExercises] = useState<readonly PersonalExercise[]>([]);
  // Déroulé modifié ici : enregistré par « Valider cette séance ».
  const [edited, setEdited] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [response, personal] = await Promise.all([apiRequest(`/api/sessions/${encodeURIComponent(id)}`), listPersonalExercises()]);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (cancelled) return;
      const record:
        | (SavedTrainingSession & {
            cancelledAt?: string | null;
            cancellationNote?: string | null;
            description?: string | null;
            convokedAt?: string | null;
            attendance?: readonly AttendanceEntry[];
          })
        | null = body?.session ?? null;
      setPersonalExercises(personal);
      const session = record ? rehydrateTrainingSession(record, personal) : null;
      setDetail(
        record && session
          ? {
              session,
              meetingAt: record.meetingAt ?? null,
              location: record.location ?? null,
              cancelledAt: record.cancelledAt ?? null,
              cancellationNote: record.cancellationNote ?? null,
              description: record.description ?? null,
              weekNumber: record.weekNumber,
              slot: record.slot,
              guidedSeason: record.cycleNumber === guidedSeasonCycle,
              convokedAt: record.convokedAt ?? null,
              attendance: record.attendance,
            }
          : null,
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [apiRequest, listPersonalExercises, id]);

  if (detail === undefined) {
    return (
      <SafeAreaView style={styles.safe}>
        <Text style={styles.muted}>Chargement de la séance…</Text>
      </SafeAreaView>
    );
  }
  if (!detail) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={[styles.page, { paddingTop: headerHeight }]}>
          <Text style={styles.muted}>Cette séance est introuvable.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const { session } = detail;
  const editable = !detail.cancelledAt && seasonSessionStatus({ meetingAt: detail.meetingAt }, now) !== "done";
  const editSession = (next: TrainingSession) => {
    setDetail((current) => (current ? { ...current, session: next } : current));
    setEdited(true);
  };
  const total = session.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  const statusLabel = detail.cancelledAt ? "Annulée" : seasonSessionStatusLabels[seasonSessionStatus({ meetingAt: detail.meetingAt }, now)];
  const done = !detail.cancelledAt && seasonSessionStatus({ meetingAt: detail.meetingAt }, now) === "done";

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]}>
        <View style={styles.statusRow}>
          <Text style={styles.step}>SÉANCE</Text>
          {detail.cancelledAt ? null : <Text style={[styles.status, done ? styles.statusDone : styles.statusPrepared]}>{statusLabel.toUpperCase()}</Text>}
        </View>
        <Text style={styles.title}>{session.title}</Text>
        <Text style={styles.muted}>
          {[detail.meetingAt ? meetingLabel(detail.meetingAt) : null, detail.location, `${total} min`].filter(Boolean).join(" · ")}
        </Text>
        {detail.cancelledAt ? (
          <CancelledBanner label="ANNULÉE" note={detail.cancellationNote} />
        ) : (
          <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/terrain/${id}` as never)} style={styles.primary}>
            <Text style={styles.primaryText}>Lancer le mode chronomètre</Text>
          </TouchableOpacity>
        )}

        {editable ? <SessionTools onChange={editSession} personalExercises={personalExercises} session={session} /> : null}
        {edited ? (
          <Text accessibilityLiveRegion="polite" style={styles.edited}>
            Déroulé modifié : touche « Valider cette séance » plus bas pour l’enregistrer.
          </Text>
        ) : null}

        {session.blocks.map((block, index) => (
          <View key={block.id} style={styles.card}>
            <Text style={styles.label}>
              {index + 1}. {activityKindLabel(block.activity).toUpperCase()} · {block.durationMinutes} MIN
            </Text>
            <Text style={styles.cardTitle}>{block.activity.title}</Text>
            {block.activity.photo ? null : (
              <TacticalPlayer exercise={block.activity} label={`Schéma tactique animé : ${block.activity.title}`} seed={block.activity.id} />
            )}
            <Text style={styles.body}>{block.activity.instruction}</Text>
            {block.activity.rules.map((rule) => (
              <Text key={rule} style={styles.muted}>
                • {rule}
              </Text>
            ))}
            {editable && block.activity.skill ? (
              <View style={styles.actions}>
                {[
                  { label: "Changer", disabled: !canReplaceSessionActivity(session, index), next: () => replaceSessionActivity(session, index) },
                  { label: "Monter", disabled: index === 0, next: () => moveSessionBlock(session, index, index - 1) },
                  { label: "Descendre", disabled: index === session.blocks.length - 1, next: () => moveSessionBlock(session, index, index + 1) },
                  { label: "Retirer", disabled: session.blocks.length === 1, next: () => removeSkillBlock(session, block.id) },
                ].map((action) => (
                  <TouchableOpacity
                    accessibilityLabel={`${action.label} : ${block.activity.title}`}
                    accessibilityRole="button"
                    disabled={action.disabled}
                    key={action.label}
                    onPress={() => editSession(action.next())}
                    style={[styles.action, action.disabled && styles.disabled]}
                  >
                    <Text style={styles.actionText}>{action.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </View>
        ))}

        {detail.cancelledAt ? null : (
          <SavedSessionDetails
            guidedSeason={detail.guidedSeason}
            isPast={done}
            onValidated={() => setEdited(false)}
            onChange={(patch) => setDetail((current) => (current ? { ...current, ...patch } : current))}
            session={session}
            sessionId={id}
            slot={detail.slot}
            state={{
              meetingAt: detail.meetingAt,
              location: detail.location,
              description: detail.description,
              convokedAt: detail.convokedAt,
              attendance: detail.attendance,
            }}
            weekNumber={detail.weekNumber}
          />
        )}

        <CancelEventPanel
          cancellationNote={detail.cancellationNote}
          cancelledAt={detail.cancelledAt}
          hideState
          noun="cette séance"
          onChange={(state) => setDetail((current) => (current ? { ...current, ...state } : current))}
          url={`/api/sessions/${encodeURIComponent(id)}/cancel`}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 48, gap: 6 },
    statusRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    status: {
      fontSize: 12,
      fontWeight: "900",
      letterSpacing: 0.8,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: radii.pill,
      borderWidth: 1,
      overflow: "hidden",
    },
    statusPrepared: { color: colors.primary, borderColor: colors.primary },
    statusDone: { color: colors.lime, borderColor: colors.lime },
    title: { maxWidth: PHOTO_TITLE_WIDTH, fontSize: 24, color: colors.ink, marginTop: 6, fontFamily: fonts.display, textTransform: "uppercase" },
    muted: { fontSize: 12, lineHeight: 17, color: colors.muted },
    primary: {
      minHeight: 52,
      marginVertical: spacing.md,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
      backgroundColor: colors.primary,
    },
    primaryText: { fontSize: 15, fontWeight: "800", color: colors.primaryInk },
    card: { padding: spacing.md, backgroundColor: colors.surface, borderRadius: radii.md, borderWidth: 1, borderColor: colors.line, marginBottom: 12, gap: 6 },
    label: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 0.6 },
    cardTitle: { fontSize: 15, fontWeight: "800", color: colors.ink },
    edited: { color: colors.warn, fontSize: 13, fontWeight: "700", marginBottom: 12 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
    action: { minHeight: 44, justifyContent: "center", paddingHorizontal: 12, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
    actionText: { fontSize: 12, fontWeight: "800", color: colors.ink },
    disabled: { opacity: 0.4 },
    body: { fontSize: 13, lineHeight: 19, color: colors.ink },
  }),
);
