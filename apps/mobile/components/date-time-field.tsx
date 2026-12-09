import { colors, getTheme, radii, spacing } from "@evolyfoot/design-tokens";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import { createElement, useState } from "react";
import { Modal, Platform, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { CalendarIcon, ClockIcon } from "./icons";
import { themedStyles } from "../lib/themed-styles";

type Mode = "date" | "datetime" | "time";

export function formatDateTime(value: Date, mode: Mode): string {
  if (mode === "time") return value.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const date = value.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (mode === "date") return date;
  return `${date} · ${value.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

// Valeur d’un <input> web (date ou datetime-local) à l’heure locale.
function webValue(value: Date, mode: Mode): string {
  if (mode === "time") return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
  const day = `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  return mode === "date" ? day : `${day}T${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

// "14:30" ↔ Date (jour du jour, heure locale) : les heures de début et de fin d'un match, tournoi ou
// plateau sont échangées en "HH:MM" avec le serveur (voir event-time.ts côté domaine).
export function dateFromTimeOfDay(value: string): Date {
  const [hours, minutes] = value.split(":").map(Number);
  const date = new Date();
  date.setHours(hours ?? 0, minutes ?? 0, 0, 0);
  return date;
}

export function timeOfDayFromDate(value: Date): string {
  return `${pad(value.getHours())}:${pad(value.getMinutes())}`;
}

// Champ heure seule ("14:30" ou `null`), même pastille que DateTimeField.
export function TimeField({ value, onChange, label }: { value: string | null; onChange: (value: string) => void; label: string }) {
  return <DateTimeField label={label} mode="time" onChange={(picked) => onChange(timeOfDayFromDate(picked))} value={value ? dateFromTimeOfDay(value) : null} />;
}

// Champ date (et heure) : une pastille lisible avec son icône, qui ouvre le sélecteur natif du
// téléphone — calendrier en ligne sur iOS, boîtes de dialogue date puis heure sur Android. Sur le
// web (captures des fiches store), un <input> natif du navigateur.
export function DateTimeField({
  value,
  onChange,
  mode = "datetime",
  label,
}: {
  value: Date | null;
  onChange: (value: Date) => void;
  mode?: Mode;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Date>(value ?? new Date());

  if (Platform.OS === "web") {
    return createElement("input", {
      "aria-label": label,
      onChange: (event: { target: { value: string } }) => {
        const raw = event.target.value;
        const parsed = mode === "time" ? (raw ? dateFromTimeOfDay(raw) : new Date(Number.NaN)) : new Date(mode === "date" ? `${raw}T00:00:00` : raw);
        if (!Number.isNaN(parsed.getTime())) onChange(parsed);
      },
      style: {
        padding: 12,
        borderRadius: radii.sm,
        border: `1px solid ${colors.line}`,
        background: colors.surface,
        color: colors.ink,
        fontSize: 15,
        colorScheme: getTheme(),
      },
      type: mode === "date" ? "date" : mode === "time" ? "time" : "datetime-local",
      value: value ? webValue(value, mode) : "",
    });
  }

  function openPicker() {
    const start = value ?? new Date();
    if (Platform.OS === "android" && mode === "time") {
      DateTimePickerAndroid.open({
        mode: "time",
        is24Hour: true,
        value: start,
        onChange: (event, time) => {
          if (event.type === "set" && time) onChange(time);
        },
      });
      return;
    }
    if (Platform.OS === "android") {
      DateTimePickerAndroid.open({
        mode: "date",
        value: start,
        onChange: (event, picked) => {
          if (event.type !== "set" || !picked) return;
          if (mode === "date") {
            onChange(picked);
            return;
          }
          DateTimePickerAndroid.open({
            mode: "time",
            is24Hour: true,
            value: picked,
            onChange: (timeEvent, time) => {
              if (timeEvent.type === "set" && time) onChange(time);
            },
          });
        },
      });
      return;
    }
    setDraft(start);
    setOpen(true);
  }

  return (
    <>
      <TouchableOpacity
        accessibilityLabel={`${label} : ${value ? formatDateTime(value, mode) : "à choisir"}`}
        accessibilityRole="button"
        onPress={openPicker}
        style={styles.field}
      >
        {mode === "time" ? <ClockIcon color={colors.primary} /> : <CalendarIcon color={colors.primary} />}
        <Text style={[styles.value, !value && styles.placeholder]}>
          {value ? formatDateTime(value, mode) : mode === "time" ? "Choisir une heure" : "Choisir une date"}
        </Text>
        {mode === "datetime" ? <ClockIcon color={colors.muted} size={18} /> : null}
      </TouchableOpacity>

      <Modal animationType="slide" onRequestClose={() => setOpen(false)} transparent visible={open}>
        <View style={styles.overlay}>
          <View style={styles.sheet}>
            <Text style={styles.title}>{label}</Text>
            <DateTimePicker
              accentColor={colors.primary}
              display={mode === "time" ? "spinner" : "inline"}
              locale="fr-FR"
              mode={mode}
              onChange={(_, picked) => picked && setDraft(picked)}
              textColor={colors.ink}
              themeVariant={getTheme()}
              value={draft}
            />
            <View style={styles.actions}>
              <TouchableOpacity accessibilityRole="button" onPress={() => setOpen(false)} style={styles.cancel}>
                <Text style={styles.cancelText}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
                style={styles.confirm}
              >
                <Text style={styles.confirmText}>Valider</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    field: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 14,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    value: { flex: 1, color: colors.ink, fontSize: 15, fontWeight: "700" },
    placeholder: { color: colors.muted, fontWeight: "500" },
    overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(3,6,10,0.7)" },
    sheet: { padding: spacing.lg, paddingBottom: spacing.xl, backgroundColor: colors.surface, borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg },
    title: { color: colors.ink, fontSize: 17, fontWeight: "900", marginBottom: spacing.sm },
    actions: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.md },
    cancel: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
    cancelText: { color: colors.ink, fontSize: 14, fontWeight: "800" },
    confirm: { flex: 1, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, backgroundColor: colors.primary },
    confirmText: { color: colors.primaryInk, fontSize: 14, fontWeight: "900" },
  }),
);
