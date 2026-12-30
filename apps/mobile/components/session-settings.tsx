import { routineDurations, routineFocuses, routineFocusLabels, sessionDurations, type RoutineFocus, type SessionRoutine } from "@evolyfoot/domain";
import { View } from "react-native";
import { SelectField, selectInRow } from "./select-field";

export interface SessionSettings {
  // Absente : durée de la séance type.
  readonly durationMinutes?: number;
  readonly routine?: SessionRoutine | null;
}

const minutesOption = (minutes: number) => ({ value: String(minutes), label: `${minutes} min` });

// Durée de la séance et routine de début de séance, comme sur le web (apps/web/src/app/session-settings.tsx).
export function SessionSettingsFields({
  value,
  onChange,
  programMinutes = 75,
}: {
  value: SessionSettings;
  onChange: (value: SessionSettings) => void;
  programMinutes?: number;
}) {
  const routine = value.routine ?? null;
  const current = value.durationMinutes ?? programMinutes;
  const durations = [...new Set([...sessionDurations, programMinutes, current])].sort((a, b) => a - b);
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <SelectField
        label="Durée de la séance"
        onChange={(minutes) => onChange({ ...value, durationMinutes: Number(minutes) })}
        options={durations.map(minutesOption)}
        style={selectInRow}
        value={String(current)}
      />
      <SelectField
        label="Routine de début"
        onChange={(focus) => onChange({ ...value, routine: focus === "none" ? null : { focus: focus as RoutineFocus, minutes: routine?.minutes ?? 10 } })}
        options={[{ value: "none", label: "Aucune" }, ...routineFocuses.map((focus) => ({ value: focus, label: routineFocusLabels[focus] }))]}
        style={selectInRow}
        value={routine?.focus ?? "none"}
      />
      {routine ? (
        <SelectField
          label="Durée de la routine"
          onChange={(minutes) => onChange({ ...value, routine: { ...routine, minutes: Number(minutes) } })}
          options={routineDurations.map(minutesOption)}
          style={selectInRow}
          value={String(routine.minutes)}
        />
      ) : null}
    </View>
  );
}
