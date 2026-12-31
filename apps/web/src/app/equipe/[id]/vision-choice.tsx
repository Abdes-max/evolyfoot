"use client";

import { readVisionAnswer, visionChoiceHint, type VisionRatings, type VisionRatingsAnswer } from "@evolyfoot/domain";
import { useEffect, useState } from "react";

// Choix « Manuel » ou « Calculé par Vision » pour les six aspects que Vision mesure.
export function VisionChoice({ playerId, chosen, onChange }: { playerId: string; chosen: boolean; onChange: (ratings: VisionRatings | null) => void }) {
  const [answer, setAnswer] = useState<VisionRatingsAnswer | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/player-evaluations/vision?playerId=${encodeURIComponent(playerId)}`).catch(() => null);
      const body = response?.ok ? await response.json().catch(() => null) : null;
      if (!cancelled) setAnswer(readVisionAnswer(body));
    })();
    return () => {
      cancelled = true;
    };
  }, [playerId]);

  const ratings = answer?.state === "ready" && Object.keys(answer.ratings).length > 0 ? answer.ratings : null;
  return (
    <div className="vision-choice">
      <div aria-label="Façon de noter" role="group">
        <button aria-pressed={!chosen} onClick={() => chosen && onChange(null)} type="button">
          Manuel
        </button>
        <button
          aria-describedby="vision-choice-hint"
          aria-pressed={chosen}
          disabled={!ratings && !chosen}
          onClick={() => !chosen && onChange(ratings)}
          type="button"
        >
          Calculé par Vision
        </button>
      </div>
      <p aria-live="polite" id="vision-choice-hint">
        {visionChoiceHint(answer, chosen)}
      </p>
    </div>
  );
}
