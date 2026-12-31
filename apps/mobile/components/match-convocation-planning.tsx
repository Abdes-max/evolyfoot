import { colors, radii } from "@evolyfoot/design-tokens";
import { useState } from "react";
import { StyleSheet, Switch, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import { themedStyles } from "../lib/themed-styles";
import { DateTimeField } from "./date-time-field";
import { SnackbarMessage } from "./snackbar";

interface PlanningState {
  visibleBeforeConvocation: boolean;
  convocationScheduledAt: string | null;
}

const dateTimeLabel = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// Même réglage que la fiche match du web (match-convocation-planning.tsx) : avant l'envoi de la
// convocation, visibilité côté joueurs et envoi planifié.
export function MatchConvocationPlanning({ matchId, value, onChange }: { matchId: string; value: PlanningState; onChange: (value: PlanningState) => void }) {
  const { apiRequest } = useAuth();
  const [scheduleAt, setScheduleAt] = useState<Date | null>(null);
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(patch: Partial<{ visibleBeforeConvocation: boolean; convocationScheduledAt: string | null }>, success: string) {
    setSaving(true);
    setFeedback("");
    const response = await apiRequest(`/api/matches/${encodeURIComponent(matchId)}/details`, { method: "PATCH", body: JSON.stringify(patch) });
    const body = await response?.json().catch(() => null);
    setSaving(false);
    if (!response?.ok || !body?.match) {
      onChange(value);
      setFeedback(typeof body?.error === "string" ? body.error : "Le réglage n’a pas été enregistré, réessaie.");
      return;
    }
    onChange({ visibleBeforeConvocation: body.match.visibleBeforeConvocation === true, convocationScheduledAt: body.match.convocationScheduledAt ?? null });
    setFeedback(success);
  }

  return (
    <View style={styles.block}>
      <View style={styles.row}>
        <Text style={styles.label}>Visible par les joueurs avant la convocation</Text>
        <Switch
          accessibilityLabel="Visible par les joueurs avant la convocation"
          disabled={saving}
          onValueChange={(visible) => {
            // L'interrupteur suit le geste tout de suite ; l'enregistrement suit.
            onChange({ ...value, visibleBeforeConvocation: visible });
            void save(
              { visibleBeforeConvocation: visible },
              visible ? "Les joueurs voient le match, sans pouvoir répondre." : "Le match apparaîtra aux joueurs à l’envoi de la convocation.",
            );
          }}
          trackColor={{ true: colors.primary, false: colors.line }}
          value={value.visibleBeforeConvocation}
        />
      </View>

      {value.convocationScheduledAt ? (
        <View>
          <Text style={styles.body}>Envoi planifié {dateTimeLabel(value.convocationScheduledAt)}.</Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={saving}
            onPress={() => void save({ convocationScheduledAt: null }, "Planification annulée.")}
            style={styles.secondary}
          >
            <Text style={styles.secondaryText}>Annuler la planification</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View>
          <Text style={styles.label}>Planifier l’envoi</Text>
          <DateTimeField label="Date et heure d’envoi de la convocation" onChange={setScheduleAt} value={scheduleAt} />
          <TouchableOpacity
            accessibilityRole="button"
            disabled={saving || !scheduleAt}
            onPress={() => scheduleAt && void save({ convocationScheduledAt: scheduleAt.toISOString() }, "Envoi planifié.")}
            style={[styles.secondary, !scheduleAt && styles.disabled]}
          >
            <Text style={styles.secondaryText}>Planifier</Text>
          </TouchableOpacity>
        </View>
      )}
      <SnackbarMessage onShown={setFeedback} text={feedback} />
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    block: { gap: 12, marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: colors.line },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
    label: { color: colors.ink, fontSize: 15, fontWeight: "700", flexShrink: 1 },
    body: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    secondary: {
      minHeight: 44,
      justifyContent: "center",
      alignItems: "center",
      marginTop: 8,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    secondaryText: { color: colors.primary, fontSize: 15, fontWeight: "700" },
    disabled: { opacity: 0.5 },
  }),
);
