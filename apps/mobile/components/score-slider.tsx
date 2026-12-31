import { colors, radii } from "@evolyfoot/design-tokens";
import { playerEvaluationMaxScore, playerEvaluationMinScore } from "@evolyfoot/domain";
import { useRef } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

const clamp = (value: number) => Math.min(playerEvaluationMaxScore, Math.max(playerEvaluationMinScore, Math.round(value)));

// Note sur 100 : la barre pour viser vite (glisser ou toucher), − et + pour ajuster d'un point.
// `note` : précision affichée à côté du nom, comme l’origine de la note.
export function ScoreSlider({ label, note, value, onChange }: { label: string; note?: string | null; value: number; onChange: (value: number) => void }) {
  const width = useRef(0);
  // Point de départ du geste et note à ce moment-là.
  const start = useRef({ x: 0, y: 0, value });

  const ratio = `${(value / playerEvaluationMaxScore) * 100}%` as const;

  return (
    <View style={styles.row}>
      <View style={styles.head}>
        <Text style={styles.label}>
          {label}
          {note ? <Text style={styles.note}>{`   ${note}`}</Text> : null}
        </Text>
        <Text style={styles.value}>{value}</Text>
      </View>
      <View style={styles.controls}>
        <TouchableOpacity
          accessibilityLabel={`Baisser ${label}`}
          accessibilityRole="button"
          hitSlop={4}
          onPress={() => onChange(clamp(value - 1))}
          style={styles.step}
        >
          <Text style={styles.stepText}>−</Text>
        </TouchableOpacity>
        <View
          onMoveShouldSetResponderCapture={(event) => {
            // Seul un geste horizontal déplace la note : faire défiler la page ne doit rien changer.
            const dx = Math.abs(event.nativeEvent.pageX - start.current.x);
            return dx > 4 && dx > Math.abs(event.nativeEvent.pageY - start.current.y);
          }}
          onResponderMove={(event) => {
            if (width.current > 0) {
              onChange(clamp(start.current.value + ((event.nativeEvent.pageX - start.current.x) / width.current) * playerEvaluationMaxScore));
            }
          }}
          onResponderTerminationRequest={() => false}
          onStartShouldSetResponderCapture={(event) => {
            start.current = { x: event.nativeEvent.pageX, y: event.nativeEvent.pageY, value };
            return false;
          }}
          style={styles.touch}
        >
          <Pressable
            accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
            accessibilityLabel={label}
            accessibilityRole="adjustable"
            accessibilityValue={{ min: playerEvaluationMinScore, max: playerEvaluationMaxScore, now: value }}
            onAccessibilityAction={(event) => onChange(clamp(value + (event.nativeEvent.actionName === "increment" ? 5 : -5)))}
            onLayout={(event) => {
              width.current = event.nativeEvent.layout.width;
            }}
            onPress={(event) => {
              // Position absente (lecteur d'écran) : la note ne bouge pas. Sur le web, elle s'appelle offsetX.
              const { locationX, offsetX } = event.nativeEvent as { locationX?: number; offsetX?: number };
              const x = locationX ?? offsetX;
              if (width.current > 0 && x !== undefined && Number.isFinite(x)) {
                onChange(clamp((x / width.current) * playerEvaluationMaxScore));
              }
            }}
            style={styles.touchArea}
          >
            {/* Sans événements : la position du toucher se lit par rapport à toute la barre. */}
            <View pointerEvents="none" style={styles.track}>
              <View style={[styles.fill, { width: ratio }]} />
            </View>
            <View pointerEvents="none" style={[styles.thumb, { left: ratio }]} />
          </Pressable>
        </View>
        <TouchableOpacity
          accessibilityLabel={`Monter ${label}`}
          accessibilityRole="button"
          hitSlop={4}
          onPress={() => onChange(clamp(value + 1))}
          style={styles.step}
        >
          <Text style={styles.stepText}>+</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    row: { gap: 4, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.line },
    head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" },
    note: { fontSize: 12, fontWeight: "700", color: colors.muted },
    label: { fontSize: 13, fontWeight: "700", color: colors.ink },
    value: { fontSize: 17, fontWeight: "800", color: colors.ink },
    controls: { flexDirection: "row", alignItems: "center", gap: 16 },
    step: { width: 40, height: 40, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center" },
    stepText: { fontSize: 18, fontWeight: "800", color: colors.primary },
    touch: { flex: 1 },
    touchArea: { height: 44, justifyContent: "center" },
    track: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.line },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
    thumb: {
      position: "absolute",
      top: 11,
      width: 22,
      height: 22,
      marginLeft: -11,
      borderRadius: 11,
      borderWidth: 3,
      borderColor: colors.primary,
      backgroundColor: "#fff",
    },
  }),
);
