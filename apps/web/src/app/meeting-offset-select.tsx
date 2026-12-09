"use client";

import { meetingOffsetChoices, meetingOffsetLabel } from "@evolyfoot/domain";

// Rendez-vous des joueurs avant le début d'un match, d'un tournoi ou d'un plateau : « Aucun » ou
// 15 min à 2 h avant. `null` = pas de rendez-vous. Une valeur hors des choix (saisie ailleurs) reste
// proposée telle quelle.
export function MeetingOffsetSelect({ value, onChange, disabled }: { value: number | null; onChange: (value: number | null) => void; disabled?: boolean }) {
  const choices: number[] = [...meetingOffsetChoices];
  if (value !== null && !choices.includes(value)) choices.push(value);
  return (
    <select disabled={disabled} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)} value={value ?? ""}>
      <option value="">Aucun</option>
      {choices
        .sort((a, b) => a - b)
        .map((minutes) => (
          <option key={minutes} value={minutes}>
            {`${meetingOffsetLabel(minutes)} avant`}
          </option>
        ))}
    </select>
  );
}
