"use client";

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
import { useId, useState, type CSSProperties } from "react";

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
        {observationGrids[aspect].map((behaviour, index) => {
          const current = answers[index];
          return (
            <fieldset key={behaviour}>
              <legend>{behaviour}</legend>
              <output>{current === undefined ? "À noter" : `${observationGridAnswers[current - 1]} · ${current}/${observationGridMaxAnswer}`}</output>
              {/* Barre de 1 à 5 : elle se remplit depuis la gauche, au clic ou en glissant. Vide tant que rien n’est noté. */}
              <div
                className="observation-grid-bar"
                style={
                  {
                    "--fill": `${current === undefined ? 0 : current === observationGridMaxAnswer ? 100 : ((current - 0.5) / observationGridMaxAnswer) * 100}%`,
                  } as CSSProperties
                }
              >
                {observationGridAnswers.map((text, position) => (
                  <label
                    key={text}
                    onPointerEnter={(event) => {
                      if (event.buttons === 1) answer(index, position + 1);
                    }}
                  >
                    <input
                      aria-label={`${position + 1}, ${text}`}
                      checked={current === position + 1}
                      name={`${id}-${index}`}
                      onChange={() => answer(index, position + 1)}
                      type="radio"
                    />
                    <span>{position + 1}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <p aria-live="polite">
          {score === null ? "La note s’affiche quand les cinq comportements sont remplis." : `${label} : ${score}/${playerEvaluationMaxScore}`}
        </p>
      </div>
    </div>
  );
}
