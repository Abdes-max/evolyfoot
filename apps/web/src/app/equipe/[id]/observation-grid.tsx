"use client";

import {
  observationGridAdvice,
  observationGridAnswers,
  observationGrids,
  observationGridScore,
  playerEvaluationAspectLabels,
  playerEvaluationMaxScore,
  type ObservationGridAspect,
} from "@evolyfoot/domain";
import { useId, useState } from "react";

// Cinq comportements à observer : la note de l'aspect se remplit dès que la grille est complète, et
// le curseur reste modifiable ensuite.
export function ObservationGrid({ aspect, onScore }: { aspect: ObservationGridAspect; onScore: (score: number) => void }) {
  const id = useId();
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
    <div className="observation-grid">
      <button aria-controls={id} aria-expanded={open} onClick={() => setOpen(!open)} type="button">
        {open ? "Fermer la grille" : `Noter le ${label.toLowerCase()} avec la grille`}
      </button>
      <div hidden={!open} id={id}>
        <p>{observationGridAdvice}</p>
        {observationGrids[aspect].map((behaviour, index) => (
          <fieldset key={behaviour}>
            <legend>{behaviour}</legend>
            <div>
              {observationGridAnswers.map((text, value) => (
                <label key={text}>
                  <input checked={answers[index] === value} name={`${id}-${index}`} onChange={() => answer(index, value)} type="radio" />
                  <span>{text}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <p aria-live="polite">
          {score === null ? "La note s’affiche quand les cinq comportements sont remplis." : `${label} : ${score}/${playerEvaluationMaxScore}`}
        </p>
      </div>
    </div>
  );
}
