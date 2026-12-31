import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { attendanceStatusLabels } from "@evolyfoot/domain";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { PhotoChoice } from "../components/photo-choice";
import { EventCard } from "../components/event-card";
import { GamesList } from "../components/games-list";
import { PlayerCard } from "../components/player-card";
import { ThemeToggle } from "../components/theme-toggle";
import { Screen } from "../components/screen";
import { WaitingApproval } from "../components/waiting-approval";
import { useAuth } from "../lib/auth-context";
import { buildAgenda, endOfCurrentWeek, useDashboard, type AgendaEvent } from "../lib/dashboard";
import { apiFetch } from "../lib/api";
import { pickPhoto } from "../lib/photo";
import { markEvaluationsRead } from "../lib/push";
import { themedStyles } from "../lib/themed-styles";
import { snackbar } from "../components/snackbar";

export default function MyCardScreen() {
  const { logout, sessionToken } = useAuth();
  useFocusEffect(
    useCallback(() => {
      if (sessionToken) void markEvaluationsRead(sessionToken);
    }, [sessionToken]),
  );
  const { dashboard, status, reload } = useDashboard();
  const [now] = useState(() => Date.now());
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoChoice, setPhotoChoice] = useState<{ original: string; cutout: string } | null>(null);

  async function savePhoto(photo: string) {
    const response = await apiFetch("/api/joueur/photo", { method: "PUT", sessionToken, body: JSON.stringify({ photo }) }).catch(() => null);
    if (!response?.ok) {
      snackbar.show("La photo n’a pas été enregistrée. Réessaie dans un instant.", "error");
      return;
    }
    await reload();
  }

  // Photo choisie dans la galerie, détourée par le serveur ; on propose les deux versions.
  async function changePhoto() {
    setPhotoBusy(true);
    try {
      const photo = await pickPhoto();
      if (!photo) return;
      const response = await apiFetch("/api/photos/detourage", { method: "POST", sessionToken, body: JSON.stringify({ image: photo }) }).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (typeof body?.image === "string") {
        setPhotoChoice({ original: photo, cutout: body.image });
      } else {
        await savePhoto(photo);
      }
    } catch {
      snackbar.show("Impossible de traiter cette image.", "error");
    } finally {
      setPhotoBusy(false);
    }
  }

  function confirmLogout() {
    Alert.alert("Mon compte", undefined, [
      { text: "Annuler", style: "cancel" },
      { text: "Notifications", onPress: () => router.push("/reglages-notifications") },
      { text: "Se déconnecter", onPress: logout },
      { text: "Supprimer mon compte", style: "destructive", onPress: () => router.push("/compte") },
    ]);
  }

  const latestCoach = dashboard?.evaluations.find((evaluation) => evaluation.source !== "player");
  // Seulement la semaine en cours : le reste est dans l’onglet Calendrier.
  const agenda = dashboard ? buildAgenda(dashboard, now).filter((event) => event.date && new Date(event.date).getTime() <= endOfCurrentWeek(now)) : [];

  return (
    <Screen
      action={
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <ThemeToggle />
          <TouchableOpacity accessibilityRole="button" onPress={confirmLogout} style={styles.logout}>
            <Text style={styles.logoutText}>Compte</Text>
          </TouchableOpacity>
        </View>
      }
      onRefresh={reload}
      title="Ma carte"
    >
      {status === "loading" && !dashboard ? <Text style={styles.note}>Chargement…</Text> : null}
      {status === "error" && !dashboard ? <Text style={styles.note}>Impossible de charger ta carte. Vérifie ta connexion.</Text> : null}
      {status === "waiting" ? <WaitingApproval /> : null}

      {dashboard ? (
        <>
          {dashboard.team ? (
            <View style={styles.teamRow}>
              <Text style={styles.team}>
                {/* « U11 - FC Horizon » contient déjà la catégorie : pas de « · U11 » en double. */}
                {dashboard.team.name.includes(dashboard.team.ageGroup) ? dashboard.team.name : `${dashboard.team.name} · ${dashboard.team.ageGroup}`}
              </Text>
            </View>
          ) : null}
          <PlayerCard
            jerseyNumber={dashboard.player.jerseyNumber}
            name={dashboard.player.name}
            photo={dashboard.player.photo}
            position={dashboard.player.position}
            preferredFoot={dashboard.player.preferredFoot}
            scores={latestCoach?.scores ?? null}
            season={dashboard.season}
            team={dashboard.team}
          />
          <TouchableOpacity accessibilityRole="button" disabled={photoBusy} onPress={() => void changePhoto()} style={styles.photoButton}>
            <Text style={styles.photoButtonText}>{photoBusy ? "Détourage…" : dashboard.player.photo ? "Changer ma photo" : "Ajouter ma photo"}</Text>
          </TouchableOpacity>
          <PhotoChoice
            cutout={photoChoice?.cutout ?? null}
            onCancel={() => setPhotoChoice(null)}
            onChoose={(photo) => {
              setPhotoChoice(null);
              void savePhoto(photo);
            }}
            original={photoChoice?.original ?? null}
          />

          <GamesList games={dashboard.games ?? []} />

          <Text style={styles.section}>Cette semaine</Text>
          {agenda.length === 0 ? <Text style={styles.note}>Rien de prévu cette semaine.</Text> : null}
          {/* Mêmes cartes que le calendrier, sans la réponse présent / absent (à donner dans l'onglet Calendrier). */}
          {agenda.map((event) => (
            <EventCard event={event} key={event.key}>
              {event.canRespond ? <ResponseStatus event={event} /> : null}
            </EventCard>
          ))}
        </>
      ) : null}
    </Screen>
  );
}

// Réponse du joueur sur la carte de l'accueil : « À répondre » mène au Calendrier, où se donne la réponse.
function ResponseStatus({ event }: { event: AgendaEvent }) {
  if (!event.myStatus) {
    return (
      <TouchableOpacity accessibilityRole="link" onPress={() => router.push("/calendrier")} style={styles.respond}>
        <Text style={styles.respondText}>À répondre au coach →</Text>
      </TouchableOpacity>
    );
  }
  const present = event.myStatus === "present";
  return (
    <Text style={[styles.answer, present ? styles.answerPresent : styles.answerAbsent]}>
      {present ? (event.byDefault ? "Présent par défaut" : "Présent ✓") : attendanceStatusLabels[event.myStatus]}
    </Text>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    respond: {
      minHeight: 44,
      justifyContent: "center",
      marginTop: spacing.sm,
      paddingHorizontal: spacing.sm,
      borderRadius: radii.sm,
      backgroundColor: colors.primary,
    },
    respondText: { color: colors.primaryInk, fontSize: 14, fontWeight: "800" },
    answer: { marginTop: spacing.sm, fontSize: 13, fontWeight: "800" },
    answerPresent: { color: colors.lime },
    answerAbsent: { color: colors.danger },
    photoButton: {
      minHeight: 44,
      justifyContent: "center",
      alignSelf: "center",
      marginTop: spacing.sm,
      paddingVertical: 8,
      paddingHorizontal: 16,
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    photoButtonText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
    logout: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    logoutText: { color: colors.ink, fontSize: 12, fontWeight: "800" },
    note: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    teamRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: spacing.sm },
    team: {
      color: colors.lime,
      fontSize: 13,
      fontWeight: "800",
      textAlign: "center",
      paddingVertical: 4,
      paddingHorizontal: 12,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      overflow: "hidden",
    },
    section: { color: colors.ink, fontSize: 22, fontWeight: "900", textTransform: "uppercase", marginTop: spacing.lg, marginBottom: spacing.sm },
  }),
);
