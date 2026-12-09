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
      // Retour à l'état d'avant (la case a été cochée tout de suite, voir onChange plus bas).
      onChange(value);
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
    void save({ convocationScheduledAt: date.toISOString() }, "");
  }

  return (
    <div className="match-convocation-planning">
      <p className="match-convocation-planning-title">Avant l’envoi</p>
      <label className="match-convocation-visibility">
        <input
          checked={value.visibleBeforeConvocation}
          disabled={saving}
          onChange={(event) => {
            const visible = event.target.checked;
            // La case suit le clic tout de suite ; l'enregistrement suit.
            onChange({ ...value, visibleBeforeConvocation: visible });
            void save(
              { visibleBeforeConvocation: visible },
              visible ? "Les joueurs voient le match, sans pouvoir répondre." : "Le match apparaîtra aux joueurs à l’envoi de la convocation.",
            );
          }}
          type="checkbox"
        />
        <span>
          Visible par les joueurs avant la convocation
          <small>Ils voient la date et le lieu, sans pouvoir répondre.</small>
        </span>
      </label>

      {value.convocationScheduledAt ? (
        <div className="match-convocation-scheduled">
          <p>
            <strong>Envoi planifié</strong>
            {dateTimeLabel(value.convocationScheduledAt)}
          </p>
          <button
            className="match-details-save"
            disabled={saving}
            onClick={() => void save({ convocationScheduledAt: null }, "Planification annulée.")}
            type="button"
          >
            Annuler la planification
          </button>
        </div>
      ) : (
        <div className="match-convocation-schedule">
          <label>
            <span>Planifier l’envoi</span>
            <input onChange={(event) => setScheduleInput(event.target.value)} type="datetime-local" value={scheduleInput} />
          </label>
          <button className="match-details-save" disabled={saving || !scheduleInput} onClick={schedule} type="button">
            Planifier l’envoi
          </button>
        </div>
      )}
      {feedback && (
        <p className="match-convocation-feedback" role="status">
          {feedback}
        </p>
      )}
    </div>
  );
}
