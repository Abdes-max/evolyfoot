import { colors, radii } from "@evolyfoot/design-tokens";
import { meetingOffsetChoices, meetingOffsetLabel } from "@evolyfoot/domain";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

// Rendez-vous des joueurs avant le début (même choix que le web, meeting-offset-select.tsx) :
// « Aucun » ou 15 min à 2 h avant. `null` = pas de rendez-vous.
export function MeetingOffsetPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const choices: (number | null)[] = [null, ...meetingOffsetChoices];
  if (value !== null && !choices.includes(value)) choices.push(value);
  return (
    <View style={styles.row}>
      {choices.map((minutes) => {
        const selected = minutes === value;
        return (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected }}
            key={minutes ?? "none"}
            onPress={() => onChange(minutes)}
            style={[styles.chip, selected && styles.chipSelected]}
          >
            <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{minutes === null ? "Aucun" : `${meetingOffsetLabel(minutes)} avant`}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
    chip: { borderColor: colors.line, borderWidth: 1, borderRadius: radii.sm, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: colors.paper },
    chipSelected: { borderColor: colors.primary, backgroundColor: colors.primary },
    chipText: { color: colors.ink, fontSize: 14 },
    chipTextSelected: { color: colors.paper, fontWeight: "600" },
  }),
);
