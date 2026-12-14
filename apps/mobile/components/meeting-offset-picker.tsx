import { meetingOffsetChoices, meetingOffsetLabel } from "@evolyfoot/domain";
import { SelectField } from "./select-field";

// Rendez-vous des joueurs avant le début (même choix que le web, meeting-offset-select.tsx) :
// « Aucun » ou 15 min à 2 h avant. `null` = pas de rendez-vous. Menu déroulant : neuf choix tenaient mal en pastilles.
// Le libellé « Rendez-vous des joueurs » est affiché par chaque écran au-dessus du champ.
export function MeetingOffsetPicker({ value, onChange }: { value: number | null; onChange: (value: number | null) => void }) {
  const choices: (number | null)[] = [null, ...meetingOffsetChoices];
  if (value !== null && !choices.includes(value)) choices.push(value);
  return (
    <SelectField
      label="Rendez-vous des joueurs"
      showLabel={false}
      onChange={(next) => onChange(next === "none" ? null : Number(next))}
      options={choices.map((minutes) => ({
        value: minutes === null ? "none" : String(minutes),
        label: minutes === null ? "Aucun" : `${meetingOffsetLabel(minutes)} avant`,
      }))}
      value={value === null ? "none" : String(value)}
    />
  );
}
