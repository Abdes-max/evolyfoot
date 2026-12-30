"use client";

import {
  activityCategoryLabels,
  activityKindLabel,
  findProgramSituation,
  findTrainingActivity,
  isActivityForBand,
  programBandOfSession,
  seasonSessionBlocks,
  situationKindLabels,
  situationMinutes,
  trainingActivityCatalogue,
  type TrainingActivity,
} from "@evolyfoot/domain";
import Link from "next/link";
import { useState } from "react";
import type { SessionSettings } from "../../../session-settings";
import { ExerciseSheet } from "../../../exercise-sheet";
import { PrepareSeasonSession } from "./prepare-season-session";

interface SeasonSessionWorkshopProps {
  sessionNumber: number;
  // Situations de la séance type, dans l'ordre.
  situationIds: readonly string[];
  // Créneau de la saison d'où la séance est ouverte : permet de la préparer.
  preparable: { week: number; slot: number } | null;
}

// Exercices proposés à la place de celui d'une situation : les autres de même type (échauffement, jeu, match…).
function alternativesTo(activity: TrainingActivity, sessionNumber: number): TrainingActivity[] {
  const band = programBandOfSession(sessionNumber);
  return trainingActivityCatalogue.filter(
    (candidate) => candidate.kind === activity.kind && !candidate.skill && candidate.id !== activity.id && isActivityForBand(candidate.id, band),
  );
}

// Situations d'une séance type de la saison, chacune avec son animation : le coach peut changer un ou plusieurs
// exercices avant de préparer la séance, qui reprend alors ses choix.
export function SeasonSessionWorkshop({ sessionNumber, situationIds, preparable }: SeasonSessionWorkshopProps) {
  const [chosen, setChosen] = useState<string[]>([...situationIds]);
  const [settings, setSettings] = useState<SessionSettings>({});
  const blocks = seasonSessionBlocks({ sessionNumber, week: preparable?.week ?? 1, slot: preparable?.slot ?? 0, activityIds: chosen, ...settings });
  const routine = blocks.filter((block) => block.situation === null);
  const changedCount = chosen.filter((id, index) => id !== situationIds[index]).length;

  function choose(index: number, id: string) {
    setChosen((current) => current.map((value, position) => (position === index ? id : value)));
  }

  return (
    <>
      {preparable && (
        <PrepareSeasonSession
          onSettings={setSettings}
          activityIds={changedCount > 0 ? chosen : undefined}
          sessionNumber={sessionNumber}
          slot={preparable.slot}
          week={preparable.week}
        />
      )}
      {changedCount > 0 && (
        <p className="seances-hint" role="status">
          {changedCount} exercice{changedCount > 1 ? "s" : ""} changé{changedCount > 1 ? "s" : ""} : la séance préparée reprendra ce choix.
        </p>
      )}
      <ol className="program-session-situations">
        {routine.map((block) => {
          const activity = findTrainingActivity(block.activityId)!;
          return (
            <li className="program-situation" key={activity.id}>
              <span className="program-situation-meta">
                Routine · {activityKindLabel(activity)} · {activity.fieldSize} · {block.durationMinutes} min
              </span>
              <h2>{activity.title}</h2>
              <ExerciseSheet activity={activity} durationMinutes={block.durationMinutes} />
            </li>
          );
        })}
        {chosen.map((id, index) => {
          const planned = blocks.find((block) => block.situation === index);
          const activity = findTrainingActivity(id)!;
          const original = findProgramSituation(situationIds[index]!);
          const situation = id === situationIds[index] ? original : undefined;
          const alternatives = alternativesTo(activity, sessionNumber);
          return (
            <li className={planned ? "program-situation" : "program-situation is-removed"} key={`${situationIds[index]}-${index}`}>
              <span className="program-situation-meta">
                {index + 1}.{" "}
                {situation
                  ? `${situationKindLabels[situation.kind]} · ${situation.sequences.count} × ${situation.sequences.minutes} min · ${situation.fieldSize}`
                  : `${activityKindLabel(activity)} · ${activity.fieldSize}`}
                {planned
                  ? ` · ${preparable ? planned.durationMinutes : original ? situationMinutes(original) : planned.durationMinutes} min prévues`
                  : " · retirée pour tenir la durée choisie"}
              </span>
              <h2>{activity.title}</h2>
              {activity.category ? <span className="activity-category-tag">{activityCategoryLabels[activity.category]}</span> : null}
              <ExerciseSheet activity={activity}>
                <div className="program-situation-change">
                  <label>
                    <span>Changer cet exercice</span>
                    <select
                      aria-label={`Changer l’exercice ${index + 1}`}
                      onChange={(event) => event.target.value && choose(index, event.target.value)}
                      value=""
                    >
                      <option value="">Choisir un autre exercice…</option>
                      {alternatives.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.title}
                          {candidate.category ? ` (${activityCategoryLabels[candidate.category]})` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  {id !== situationIds[index] && (
                    <button onClick={() => choose(index, situationIds[index]!)} type="button">
                      Remettre l’exercice du programme
                    </button>
                  )}
                </div>
              </ExerciseSheet>
              {situation?.rotation && (
                <p>
                  <strong>Rotations :</strong> {situation.rotation}
                </p>
              )}
              {situation?.variation && (
                <p>
                  <strong>Variante :</strong> {situation.variation}
                </p>
              )}
              <Link href={`/bibliotheque/${activity.id}`}>Voir la fiche complète</Link>
            </li>
          );
        })}
      </ol>
    </>
  );
}
