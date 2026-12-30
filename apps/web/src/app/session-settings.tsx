"use client";

import { routineDurations, routineFocuses, routineFocusLabels, sessionDurations, type RoutineFocus, type SessionRoutine } from "@evolyfoot/domain";

export interface SessionSettings {
  // Absente : durée de la séance type.
  readonly durationMinutes?: number;
  readonly routine?: SessionRoutine | null;
}

// Durée de la séance et routine de début de séance : mêmes menus pour un créneau de la saison et pour une séance.
export function SessionSettingsFields({
  value,
  onChange,
  context,
  programMinutes = 75,
}: {
  value: SessionSettings;
  onChange: (value: SessionSettings) => void;
  // Précise le menu aux lecteurs d'écran quand il y en a plusieurs (« mardi »).
  context?: string;
  programMinutes?: number;
}) {
  const suffix = context ? ` (${context})` : "";
  const routine = value.routine ?? null;
  return (
    <div className="session-settings">
      <label>
        <span>Durée de la séance</span>
        <select
          aria-label={`Durée de la séance${suffix}`}
          onChange={(event) => onChange({ ...value, durationMinutes: Number(event.target.value) })}
          value={value.durationMinutes ?? programMinutes}
        >
          {[...new Set([...sessionDurations, programMinutes, value.durationMinutes ?? programMinutes])]
            .sort((a, b) => a - b)
            .map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
        </select>
      </label>
      <label>
        <span>Routine de début</span>
        <select
          aria-label={`Routine de début${suffix}`}
          onChange={(event) =>
            onChange({ ...value, routine: event.target.value ? { focus: event.target.value as RoutineFocus, minutes: routine?.minutes ?? 10 } : null })
          }
          value={routine?.focus ?? ""}
        >
          <option value="">Aucune</option>
          {routineFocuses.map((focus) => (
            <option key={focus} value={focus}>
              {routineFocusLabels[focus]}
            </option>
          ))}
        </select>
      </label>
      {routine && (
        <label>
          <span>Durée de la routine</span>
          <select
            aria-label={`Durée de la routine${suffix}`}
            onChange={(event) => onChange({ ...value, routine: { ...routine, minutes: Number(event.target.value) } })}
            value={routine.minutes}
          >
            {routineDurations.map((minutes) => (
              <option key={minutes} value={minutes}>
                {minutes} min
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
