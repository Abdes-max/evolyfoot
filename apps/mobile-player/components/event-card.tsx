import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import type { ReactNode } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { AgendaEvent } from "../lib/dashboard";
import { openInMaps } from "../lib/open-in-maps";
import { themedStyles } from "../lib/themed-styles";

export const kindLabels: Record<AgendaEvent["kind"], string> = { match: "MATCH", training: "ENTRAÎNEMENT", tournament: "TOURNOI", plateau: "PLATEAU" };

// Carte d'un match, d'une séance ou d'une compétition : bloc date, type, titre, heure et lieu (lien vers
// les cartes). Partagée par l'onglet Calendrier, qui y ajoute la réponse présent / absent en `children`,
// et par « Ma carte », qui n'affiche que le rendez-vous.
export function EventCard({ event, children }: { event: AgendaEvent; children?: ReactNode }) {
  const day = event.date ? new Date(event.date) : null;
  return (
    <View style={styles.event}>
      <View style={styles.row}>
        <View style={styles.dateBlock}>
          <Text style={styles.dateMonth}>{day ? day.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "").toUpperCase() : "—"}</Text>
          <Text style={styles.dateDay}>{day ? day.getDate() : "?"}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {/* Le titre d'un entraînement est déjà « Entraînement » : pas de surtitre en double. */}
          {event.kind === "training" ? null : (
            <View style={styles.kindRow}>
              <Text style={styles.kind}>{kindLabels[event.kind]}</Text>
              {event.venue ? (
                <View style={[styles.venue, event.venue === "home" ? styles.venueHome : styles.venueAway]}>
                  <Text style={[styles.venueText, event.venue === "home" ? styles.venueTextHome : styles.venueTextAway]}>
                    {event.venue === "home" ? "Domicile" : "Extérieur"}
                  </Text>
                </View>
              ) : null}
            </View>
          )}
          {event.cancelled ? <Text style={styles.cancelled}>ANNULÉ</Text> : null}
          <Text style={[styles.title, event.cancelled && styles.titleCancelled]}>{event.title}</Text>
          {event.cancelled && event.cancellationNote ? <Text style={styles.cancelNote}>{event.cancellationNote}</Text> : null}
          <Text style={styles.meta}>{event.dateLabel}</Text>
          {/* Rendez-vous et horaires sur leur ligne, plus lisibles qu'à la suite de la date. */}
          {event.time && !event.cancelled ? <Text style={styles.time}>{event.time}</Text> : null}
          {event.location ? (
            <TouchableOpacity accessibilityRole="link" onPress={() => void openInMaps(event.location!)} style={styles.place}>
              <Text style={styles.placeText}>{event.location}</Text>
              <Text style={styles.placeLink}>Itinéraire →</Text>
            </TouchableOpacity>
          ) : null}
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    event: {
      padding: spacing.md,
      marginBottom: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.primaryDark,
      backgroundColor: colors.surface,
    },
    row: { flexDirection: "row", gap: spacing.md },
    dateBlock: { width: 52, alignItems: "center", paddingTop: 2 },
    dateMonth: { color: colors.muted, fontSize: 12, fontWeight: "800", letterSpacing: 0.5 },
    dateDay: { color: colors.ink, fontSize: 28, fontWeight: "900", lineHeight: 32 },
    kindRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    kind: { color: colors.lime, fontSize: 12, fontWeight: "900" },
    venue: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radii.pill, borderWidth: 1 },
    venueHome: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    venueAway: { borderColor: colors.orange, backgroundColor: "transparent" },
    venueText: { fontSize: 12, fontWeight: "800" },
    venueTextHome: { color: colors.primary },
    venueTextAway: { color: colors.orange },
    title: { color: colors.ink, fontSize: 17, fontWeight: "800", marginTop: 3 },
    titleCancelled: { textDecorationLine: "line-through", color: colors.muted },
    cancelled: { color: colors.danger, fontSize: 12, fontWeight: "900" },
    cancelNote: { color: colors.ink, fontSize: 13, lineHeight: 18, marginTop: 3 },
    meta: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 3 },
    time: { color: colors.ink, fontSize: 14, fontWeight: "800", lineHeight: 20, marginTop: 2 },
    place: { minHeight: 44, marginTop: spacing.sm, padding: spacing.sm, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.primaryDark },
    placeText: { color: colors.ink, fontSize: 13, fontWeight: "700" },
    placeLink: { color: colors.primary, fontSize: 12, fontWeight: "800", marginTop: 2 },
  }),
);
