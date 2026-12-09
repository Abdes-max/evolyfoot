"use client";

import { useState } from "react";
import { parseDatetimeInputValue, toDatetimeInputValue } from "../../date-format";

interface PlanningState {
  visibleBeforeConvocation: boolean;
  convocationScheduledAt: string | null;
}

const dateTimeLabel = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

// Avant l'envoi de la convocation : le coach choisit si les joueurs voient déjà le match (sans
// pouvoir répondre) et peut planifier l'envoi à une date et une heure.
export function MatchConvocationPlanning({ matchId, value, onChange }: { matchId: string; value: PlanningState; onChange: (value: PlanningState) => void }) {
  const [scheduleInput, setScheduleInput] = useState(toDatetimeInputValue(value.convocationScheduledAt));
  const [feedback, setFeedback] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(patch: Partial<{ visibleBeforeConvocation: boolean; convocationScheduledAt: string | null }>, success: string) {
    setSaving(true);
    setFeedback("");
    const response = await fetch(`/api/matches/${matchId}/details`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => null);
    const body = await response?.json().catch(() => null);
    setSaving(false);
    if (!response?.ok || !body?.match) {
      setFeedback(typeof body?.error === "string" ? body.error : "Le réglage n’a pas été enregistré, réessaie.");
      return;
    }
    onChange({ visibleBeforeConvocation: body.match.visibleBeforeConvocation, convocationScheduledAt: body.match.convocationScheduledAt });
    setFeedback(success);
  }

  function schedule() {
    const date = parseDatetimeInputValue(scheduleInput);
    if (!date) {
      setFeedback("Choisis la date et l’heure d’envoi.");
      return;
    }
    void save({ convocationScheduledAt: date.toISOString() }, "Envoi planifié.");
  }

  return (
    <div className="match-convocation-planning">
      <label className="match-convocation-visibility">
        <input
          checked={value.visibleBeforeConvocation}
          disabled={saving}
          onChange={(event) =>
            void save(
              { visibleBeforeConvocation: event.target.checked },
              event.target.checked ? "Les joueurs voient le match, sans pouvoir répondre." : "Le match apparaîtra aux joueurs à l’envoi de la convocation.",
            )
          }
          type="checkbox"
        />
        Visible par les joueurs avant la convocation
      </label>

      {value.convocationScheduledAt ? (
        <p className="match-convocation-scheduled">
          Envoi planifié {dateTimeLabel(value.convocationScheduledAt)}.{" "}
          <button className="text-button" disabled={saving} onClick={() => void save({ convocationScheduledAt: null }, "Planification annulée.")} type="button">
            Annuler la planification
          </button>
        </p>
      ) : (
        <div className="match-convocation-schedule">
          <label>
            Planifier l’envoi
            <input onChange={(event) => setScheduleInput(event.target.value)} type="datetime-local" value={scheduleInput} />
          </label>
          <button className="secondary" disabled={saving || !scheduleInput} onClick={schedule} type="button">
            Planifier
          </button>
        </div>
      )}
      {feedback && (
        <p className="field-hint" role="status">
          {feedback}
        </p>
      )}
    </div>
  );
}
