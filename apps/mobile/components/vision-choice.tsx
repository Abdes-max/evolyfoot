import { colors, radii } from "@evolyfoot/design-tokens";
import { readVisionAnswer, visionChoiceHint, type VisionRatings, type VisionRatingsAnswer } from "@evolyfoot/domain";
import { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import { themedStyles } from "../lib/themed-styles";

// Choix « Manuel » ou « Calculé par Vision » pour les six aspects que Vision mesure.
export function VisionChoice({ playerId, chosen, onChange }: { playerId: string; chosen: boolean; onChange: (ratings: VisionRatings | null) => void }) {
  const { apiRequest } = useAuth();
  const [answer, setAnswer] = useState<VisionRatingsAnswer | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await apiRequest(`/api/player-evaluations/vision?playerId=${encodeURIComponent(playerId)}`);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (!cancelled) setAnswer(readVisionAnswer(body));
    })();
    return () => {
      cancelled = true;
    };
  }, [apiRequest, playerId]);

  const ratings = answer?.state === "ready" && Object.keys(answer.ratings).length > 0 ? answer.ratings : null;
  const disabled = !ratings && !chosen;
  return (
    <View style={styles.box}>
      <View accessibilityLabel="Façon de noter" accessibilityRole="radiogroup" style={styles.options}>
        <TouchableOpacity
          accessibilityRole="radio"
          accessibilityState={{ checked: !chosen }}
          onPress={() => chosen && onChange(null)}
          style={[styles.option, !chosen && styles.optionOn]}
        >
          <Text style={[styles.optionText, !chosen && styles.optionTextOn]}>Manuel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          accessibilityRole="radio"
          accessibilityState={{ checked: chosen, disabled }}
          disabled={disabled}
          onPress={() => !chosen && onChange(ratings)}
          style={[styles.option, chosen && styles.optionOn, disabled && styles.optionOff]}
        >
          <Text style={[styles.optionText, chosen && styles.optionTextOn]}>Calculé par Vision</Text>
        </TouchableOpacity>
      </View>
      <Text accessibilityLiveRegion="polite" style={styles.hint}>
        {visionChoiceHint(answer, chosen)}
      </Text>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    box: { marginTop: 8, marginBottom: 12, gap: 8 },
    options: { flexDirection: "row", padding: 3, gap: 3, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
    option: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", paddingHorizontal: 6, borderRadius: radii.sm - 3 },
    optionOn: { backgroundColor: colors.primary },
    optionOff: { opacity: 0.45 },
    optionText: { fontSize: 13, fontWeight: "800", color: colors.ink },
    optionTextOn: { color: colors.primaryInk },
    hint: { fontSize: 12, lineHeight: 17, color: colors.muted },
  }),
);
