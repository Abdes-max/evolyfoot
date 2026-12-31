import { colors, radii } from "@evolyfoot/design-tokens";
import {
  observationGridAdvice,
  observationGridAnswers,
  observationGrids,
  observationGridScore,
  playerEvaluationAspectLabels,
  playerEvaluationMaxScore,
  type ObservationGridAspect,
} from "@evolyfoot/domain";
import { useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

// Même grille que sur le site : la note se remplit dès que les cinq comportements sont observés, et
// reste modifiable avec − et +.
export function ObservationGrid({ aspect, onScore }: { aspect: ObservationGridAspect; onScore: (score: number) => void }) {
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<readonly (number | undefined)[]>([]);
  const score = observationGridScore(aspect, answers);
  const label = playerEvaluationAspectLabels[aspect];

  function answer(index: number, value: number) {
    const next = observationGrids[aspect].map((_, position) => (position === index ? value : answers[position]));
    setAnswers(next);
    const total = observationGridScore(aspect, next);
    if (total !== null) {
      onScore(total);
    }
  }

  return (
    <View>
      <TouchableOpacity accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={styles.toggle}>
        <Text style={styles.link}>{open ? "Fermer la grille" : `Noter le ${label.toLowerCase()} avec la grille`}</Text>
      </TouchableOpacity>
      {open ? (
        <View style={styles.panel}>
          <Text style={styles.muted}>{observationGridAdvice}</Text>
          {observationGrids[aspect].map((behaviour, index) => (
            <View accessibilityLabel={behaviour} accessibilityRole="radiogroup" key={behaviour} style={styles.question}>
              <Text style={styles.behaviour}>{behaviour}</Text>
              <View style={styles.answers}>
                {observationGridAnswers.map((text, value) => {
                  const checked = answers[index] === value;
                  return (
                    <TouchableOpacity
                      accessibilityLabel={`${behaviour} : ${text}`}
                      accessibilityRole="radio"
                      accessibilityState={{ checked }}
                      key={text}
                      onPress={() => answer(index, value)}
                      style={[styles.answer, checked && styles.answerChecked]}
                    >
                      <Text style={[styles.answerText, checked && styles.link]}>{text}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ))}
          <Text accessibilityLiveRegion="polite" style={styles.muted}>
            {score === null ? "La note s’affiche quand les cinq comportements sont remplis." : `${label} : ${score}/${playerEvaluationMaxScore}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    toggle: { minHeight: 44, justifyContent: "center" },
    link: { fontSize: 13, fontWeight: "800", color: colors.primary },
    panel: { padding: 12, borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line, marginBottom: 10 },
    muted: { fontSize: 12, lineHeight: 16, color: colors.muted },
    question: { marginVertical: 8 },
    behaviour: { fontSize: 13, fontWeight: "700", color: colors.ink, marginBottom: 6 },
    answers: { flexDirection: "row", gap: 6 },
    answer: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, borderWidth: 1, borderColor: colors.line },
    answerChecked: { borderColor: colors.primary },
    answerText: { fontSize: 13, fontWeight: "800", color: colors.muted },
  }),
);
