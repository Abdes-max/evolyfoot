import { colors, radii } from "@evolyfoot/design-tokens";
import {
  observationGridAdvice,
  observationGridAnswers,
  observationGridMaxAnswer,
  observationGrids,
  observationGridScore,
  playerEvaluationAspectLabels,
  playerEvaluationMaxScore,
  type ObservationGridAspect,
} from "@evolyfoot/domain";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { themedStyles } from "../lib/themed-styles";

const clampAnswer = (value: number) => Math.min(observationGridMaxAnswer, Math.max(1, value));

// Barre de 1 à 5 : elle se remplit depuis la gauche, au toucher ou en glissant. Vide tant que rien n'est noté.
function AnswerBar({ behaviour, value, onChange }: { behaviour: string; value: number | undefined; onChange: (value: number) => void }) {
  const width = useRef(0);
  // Début du geste : position sur l'écran, et position dans la barre.
  const start = useRef({ x: 0, y: 0, inBar: 0 });
  const position = `${value === undefined ? 0 : ((value - 0.5) / observationGridMaxAnswer) * 100}%` as const;

  function answerAt(x: number) {
    if (width.current > 0 && Number.isFinite(x)) {
      const next = clampAnswer(Math.ceil((x / width.current) * observationGridMaxAnswer));
      if (next !== value) onChange(next);
    }
  }

  return (
    <View style={styles.question}>
      <View style={styles.head}>
        <Text style={styles.behaviour}>{behaviour}</Text>
        <Text style={value === undefined ? styles.muted : styles.link}>
          {value === undefined ? "À noter" : `${observationGridAnswers[value - 1]} · ${value}/${observationGridMaxAnswer}`}
        </Text>
      </View>
      <View
        onMoveShouldSetResponderCapture={(event) => {
          // Seul un geste horizontal note : faire défiler la page ne doit rien changer.
          const dx = Math.abs(event.nativeEvent.pageX - start.current.x);
          return dx > 4 && dx > Math.abs(event.nativeEvent.pageY - start.current.y);
        }}
        onResponderMove={(event) => answerAt(start.current.inBar + event.nativeEvent.pageX - start.current.x)}
        onResponderTerminationRequest={() => false}
        onStartShouldSetResponderCapture={(event) => {
          const { locationX, offsetX, pageX, pageY } = event.nativeEvent as typeof event.nativeEvent & { offsetX?: number };
          start.current = { x: pageX, y: pageY, inBar: locationX ?? offsetX ?? Number.NaN };
          return false;
        }}
      >
        <Pressable
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          accessibilityLabel={behaviour}
          accessibilityRole="adjustable"
          accessibilityValue={{ min: 1, max: observationGridMaxAnswer, now: value, text: value === undefined ? "À noter" : observationGridAnswers[value - 1] }}
          onAccessibilityAction={(event) => onChange(clampAnswer((value ?? 0) + (event.nativeEvent.actionName === "increment" ? 1 : -1)))}
          onLayout={(event) => {
            width.current = event.nativeEvent.layout.width;
          }}
          onPress={(event) => {
            // Sur le web, la position s'appelle offsetX.
            const { locationX, offsetX } = event.nativeEvent as { locationX?: number; offsetX?: number };
            answerAt(locationX ?? offsetX ?? Number.NaN);
          }}
          style={styles.bar}
        >
          {/* Sans événements : la position du toucher se lit par rapport à toute la barre. */}
          <View pointerEvents="none" style={styles.track}>
            <View style={[styles.fill, { width: value === observationGridMaxAnswer ? "100%" : position }]} />
          </View>
          {value === undefined ? null : <View pointerEvents="none" style={[styles.thumb, { left: position }]} />}
          <View pointerEvents="none" style={styles.numbers}>
            {observationGridAnswers.map((text, step) => (
              <Text key={text} style={[styles.number, value === step + 1 && styles.numberChecked]}>
                {step + 1}
              </Text>
            ))}
          </View>
        </Pressable>
      </View>
    </View>
  );
}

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
            <AnswerBar behaviour={behaviour} key={behaviour} onChange={(value) => answer(index, value)} value={answers[index]} />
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
    head: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 10 },
    behaviour: { flex: 1, fontSize: 13, fontWeight: "700", color: colors.ink },
    bar: { height: 50, paddingTop: 12 },
    track: { height: 8, borderRadius: 4, overflow: "hidden", backgroundColor: colors.line },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
    thumb: {
      position: "absolute",
      top: 5,
      width: 22,
      height: 22,
      marginLeft: -11,
      borderRadius: 11,
      borderWidth: 3,
      borderColor: colors.primary,
      backgroundColor: "#fff",
    },
    numbers: { flexDirection: "row", marginTop: 10 },
    number: { flex: 1, textAlign: "center", fontSize: 12, fontWeight: "800", color: colors.muted },
    numberChecked: { color: colors.primary },
  }),
);
