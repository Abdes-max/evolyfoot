import {
  addSkillBlock,
  getSessionDuration,
  personalExerciseToActivity,
  sessionDurations,
  sessionSkillActivities,
  setSessionDuration,
  skillFocusLabels,
  type PersonalExercise,
  type SkillFocus,
  type TrainingSession,
} from "@evolyfoot/domain";
import { View } from "react-native";
import { SelectField, selectInRow } from "./select-field";

const focuses: readonly SkillFocus[] = ["motricite", "coordination"];

// Durée totale et ajout d'un exercice de motricité ou de coordination, pour n'importe quelle séance.
export function SessionTools({
  session,
  personalExercises = [],
  onChange,
}: {
  session: TrainingSession;
  personalExercises?: readonly PersonalExercise[];
  onChange: (session: TrainingSession) => void;
}) {
  const duration = getSessionDuration(session);
  const durations = [...new Set([...sessionDurations, duration])].sort((a, b) => a - b);
  const activities = focuses.flatMap((focus) => [
    ...sessionSkillActivities(session, focus),
    ...personalExercises.filter((exercise) => exercise.skill === focus).map(personalExerciseToActivity),
  ]);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
      <SelectField
        label="Durée de la séance"
        onChange={(minutes) => onChange(setSessionDuration(session, Number(minutes)))}
        options={durations.map((minutes) => ({ value: String(minutes), label: `${minutes} min` }))}
        style={selectInRow}
        value={String(duration)}
      />
      <SelectField
        label="Motricité / Coordination"
        onChange={(id) => {
          const activity = activities.find((candidate) => candidate.id === id);
          if (activity) onChange(addSkillBlock(session, activity));
        }}
        options={activities.map((activity) => ({ value: activity.id, label: `${skillFocusLabels[activity.skill!]} · ${activity.title}` }))}
        placeholder="+ Ajouter"
        style={selectInRow}
      />
    </View>
  );
}
