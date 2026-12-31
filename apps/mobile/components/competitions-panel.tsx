import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import { router, useFocusEffect } from "expo-router";
import { validateEventTimes, type PlayerSelection } from "@evolyfoot/domain";
import { useCallback, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import {
  competitionDateLabel,
  competitionKinds,
  isPastCompetition,
  sortCompetitions,
  withTimes,
  type Competition,
  type CompetitionKind,
} from "../lib/competitions";
import { ConcernedPlayersPicker, type ConcernedPlayer } from "./concerned-players-picker";
import { ConvocationSummary } from "./convocation-summary";
import { CalendarIcon, PinIcon } from "./icons";
import { DateTimeField, TimeField } from "./date-time-field";
import { PlaceInput } from "./place-input";
import { MeetingOffsetPicker } from "./meeting-offset-picker";
import { themedStyles } from "../lib/themed-styles";
import { SnackbarMessage } from "./snackbar";

async function readError(response: Response | null): Promise<string> {
  const body = response ? await response.json().catch(() => ({})) : {};
  return typeof body.error === "string" ? body.error : "Une erreur est survenue.";
}

// Section « Tournois » ou « Plateaux » de l'onglet Matchs, comme competitions-panel.tsx côté web :
// ajout rapide (nom, date, bilan) puis une carte par compétition menant à sa fiche.
// `scope` : n'affiche que les compétitions à venir ou passées (l'ajout reste toujours possible).
export function CompetitionsPanel({ kind, scope }: { kind: CompetitionKind; scope?: "upcoming" | "past" }) {
  const { apiRequest } = useAuth();
  const { endpoint, listKey, itemKey, title, singular } = competitionKinds[kind];
  const [items, setItems] = useState<Competition[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [dateValue, setDateValue] = useState<Date | null>(null);
  // Heures de début et de fin ("HH:MM"), exigées à la création.
  const [startTime, setStartTime] = useState<string | null>(null);
  const [endTime, setEndTime] = useState<string | null>(null);
  // Rendez-vous des joueurs, en minutes avant le début (`null` = aucun).
  const [meetingOffsetMinutes, setMeetingOffsetMinutes] = useState<number | null>(null);
  const [result, setResult] = useState("");
  const [location, setLocation] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [roster, setRoster] = useState<ConcernedPlayer[]>([]);
  // Joueurs concernés, tout l'effectif par défaut (voir ConcernedPlayersPicker).
  const [selectedPlayerIds, setSelectedPlayerIds] = useState<PlayerSelection>(null);

  // Rechargée à chaque retour sur l'onglet : une fiche modifiée ou retirée se reflète aussitôt.
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      (async () => {
        const [response, rosterResponse] = await Promise.all([apiRequest(endpoint), apiRequest("/api/roster")]);
        const body = response?.ok ? await response.json().catch(() => null) : null;
        const rosterBody = rosterResponse?.ok ? await rosterResponse.json().catch(() => null) : null;
        if (!cancelled && Array.isArray(body?.[listKey])) {
          setItems(body[listKey]);
        }
        if (!cancelled && Array.isArray(rosterBody?.players)) {
          setRoster(rosterBody.players);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [apiRequest, endpoint, listKey]),
  );

  const filtered = scope ? items.filter((item) => isPastCompetition(item) === (scope === "past")) : items;
  // À venir : les plus proches d'abord ; passées : les plus récentes d'abord.
  const visible = scope === "past" ? sortCompetitions(filtered).reverse() : sortCompetitions(filtered);

  async function add() {
    // Jour choisi à l’heure locale, enregistré à minuit UTC comme avant (format de l’API).
    const date = dateValue
      ? `${dateValue.getFullYear()}-${String(dateValue.getMonth() + 1).padStart(2, "0")}-${String(dateValue.getDate()).padStart(2, "0")}`
      : null;
    if (!name.trim() || !date) {
      setError("Indique un nom et une date.");
      return;
    }
    const timeErrors = validateEventTimes(startTime, endTime, true);
    if (timeErrors.startTime || timeErrors.endTime) {
      setError(timeErrors.startTime ?? timeErrors.endTime!);
      return;
    }
    setSubmitting(true);
    setError("");
    const iso = `${date}T00:00:00.000Z`;
    const response = await apiRequest(endpoint, {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        dateLabel: competitionDateLabel(iso),
        date: iso,
        startTime,
        endTime,
        meetingOffsetMinutes,
        location: location.trim() || undefined,
        result: result.trim() || undefined,
        selectedPlayerIds,
      }),
    });
    setSubmitting(false);
    if (!response?.ok) {
      setError(await readError(response));
      return;
    }
    const body = await response.json();
    setItems((current) => [body[itemKey], ...current]);
    setName("");
    setDateValue(null);
    setStartTime(null);
    setEndTime(null);
    setMeetingOffsetMinutes(null);
    setResult("");
    setLocation("");
    setSelectedPlayerIds(null);
    setAdding(false);
  }

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {!adding && (
          <TouchableOpacity accessibilityLabel={`Ajouter un ${singular}`} accessibilityRole="button" onPress={() => setAdding(true)} style={styles.addButton}>
            <Text style={styles.addButtonText}>+ Ajouter</Text>
          </TouchableOpacity>
        )}
      </View>

      {adding && (
        <View style={styles.form}>
          <TextInput accessibilityLabel={`Nom du ${singular}`} onChangeText={setName} placeholder={`Nom du ${singular}`} style={styles.input} value={name} />
          <DateTimeField label="Date" mode="date" onChange={setDateValue} value={dateValue} />
          <View style={styles.timesRow}>
            <View style={styles.timeColumn}>
              <Text style={styles.timeLabel}>Début</Text>
              <TimeField label="Heure de début" onChange={setStartTime} value={startTime} />
            </View>
            <View style={styles.timeColumn}>
              <Text style={styles.timeLabel}>Fin</Text>
              <TimeField label="Heure de fin" onChange={setEndTime} value={endTime} />
            </View>
          </View>
          <Text style={styles.timeLabel}>Rendez-vous des joueurs</Text>
          <MeetingOffsetPicker onChange={setMeetingOffsetMinutes} value={meetingOffsetMinutes} />
          <PlaceInput onChange={setLocation} value={location} />
          <TextInput accessibilityLabel="Bilan" onChangeText={setResult} placeholder="Bilan (optionnel)" style={styles.input} value={result} />
          <ConcernedPlayersPicker
            hint="Seuls les joueurs cochés voient l’événement, reçoivent la convocation et peuvent répondre."
            onChange={setSelectedPlayerIds}
            roster={roster}
            value={selectedPlayerIds}
          />
          <SnackbarMessage kind="error" onShown={setError} text={error} />
          <View style={styles.actions}>
            <TouchableOpacity accessibilityRole="button" disabled={submitting || selectedPlayerIds?.length === 0} onPress={add} style={styles.submitButton}>
              <Text style={styles.submitButtonText}>{submitting ? "Ajout…" : "Ajouter"}</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={() => setAdding(false)} style={styles.cancelButton}>
              <Text style={styles.cancelButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {items.length === 0 ? (
        <Text style={styles.empty}>Aucun {singular} pour l’instant.</Text>
      ) : (
        (scope ? visible : sortCompetitions(items)).map((item) => {
          const past = isPastCompetition(item);
          return (
            <TouchableOpacity
              accessibilityLabel={`${item.name} — Voir le détail`}
              accessibilityRole="button"
              key={item.id}
              onPress={() => router.push({ pathname: "/competition/[id]", params: { id: item.id, kind } })}
              style={styles.card}
            >
              <View style={[styles.statusBadge, past && styles.statusBadgePast, item.cancelledAt && styles.statusBadgeCancelled]}>
                <Text style={[styles.statusText, past && styles.statusTextPast, item.cancelledAt && styles.statusTextCancelled]}>
                  {item.cancelledAt ? "Annulé" : item.finishedAt ? "Terminé" : past ? "Passé" : "À venir"}
                </Text>
              </View>
              <Text style={styles.cardTitle}>{item.name}</Text>
              <View style={styles.metaRow}>
                <CalendarIcon color={colors.primary} size={16} />
                <Text style={styles.cardBody}>{withTimes(item.dateLabel, item.startTime, item.endTime)}</Text>
              </View>
              {item.location ? (
                <View style={styles.metaRow}>
                  <PinIcon color={colors.primary} size={16} />
                  <Text style={styles.cardBody}>{item.location}</Text>
                </View>
              ) : null}
              {item.cancelledAt ? (
                <Text
                  style={styles.cancelledLine}
                >{`${singular.charAt(0).toUpperCase()}${singular.slice(1)} annulé${item.cancellationNote ? ` : ${item.cancellationNote}` : ""}`}</Text>
              ) : null}
              {item.result ? <Text style={styles.cardBody}>{item.result}</Text> : null}
              {!item.cancelledAt && (!past || item.convokedAt) ? (
                <ConvocationSummary attendance={item.attendance} convokedAt={item.convokedAt} roster={roster} selectedPlayerIds={item.selectedPlayerIds} />
              ) : null}
              {item.cancelledAt ? null : <Text style={styles.cardLink}>Voir le détail →</Text>}
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    section: { marginTop: 30 },
    header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    title: { fontSize: 18, fontWeight: "800", color: colors.ink },
    addButton: {
      minHeight: 44,
      paddingHorizontal: 12,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.primary,
      borderRadius: radii.sm,
    },
    addButtonText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    form: { marginTop: 12, padding: spacing.md, gap: 10, borderWidth: 1, borderColor: colors.line, borderRadius: radii.md, backgroundColor: colors.surface },
    input: { backgroundColor: colors.paper, borderColor: colors.line, borderWidth: 1, borderRadius: radii.sm, padding: 12, color: colors.ink },
    fieldError: { color: colors.danger, fontSize: 12 },
    timesRow: { flexDirection: "row", gap: 10 },
    timeColumn: { flex: 1, gap: 4 },
    timeLabel: { color: colors.muted, fontSize: 12, fontWeight: "700" },
    actions: { flexDirection: "row", gap: 10 },
    submitButton: {
      minHeight: 44,
      paddingHorizontal: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
      borderRadius: radii.sm,
    },
    submitButtonText: { color: colors.primaryInk, fontSize: 12, fontWeight: "800" },
    cancelButton: {
      minHeight: 44,
      paddingHorizontal: 16,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.sm,
    },
    cancelButtonText: { color: colors.muted, fontSize: 12, fontWeight: "800" },
    empty: { color: colors.muted, fontSize: 12, marginTop: 12 },
    card: { marginTop: 12, padding: spacing.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: radii.md },
    statusBadgeCancelled: { backgroundColor: colors.alert, borderColor: colors.alert },
    statusTextCancelled: { color: "#ffffff" },
    statusBadge: { alignSelf: "flex-start", paddingVertical: 5, paddingHorizontal: 10, borderRadius: radii.pill, backgroundColor: colors.primarySoft },
    statusBadgePast: { backgroundColor: "rgba(52,211,153,.14)" },
    statusText: { fontSize: 12, fontWeight: "800", color: colors.primary, textTransform: "uppercase" },
    statusTextPast: { color: colors.success },
    cardTitle: { fontSize: 16, fontWeight: "800", color: colors.ink, marginTop: 6 },
    metaRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 },
    cardBody: { color: colors.muted, fontSize: 12, marginTop: 2 },
    cancelledLine: { color: colors.danger, fontSize: 12.5, fontWeight: "800", marginTop: 6 },
    cardLink: { color: colors.primary, fontSize: 12, fontWeight: "800", marginTop: 8 },
  }),
);
