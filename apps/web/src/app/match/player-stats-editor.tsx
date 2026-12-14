"use client";

import { matchResultMaxGoals } from "@evolyfoot/domain";
import { useState } from "react";

type StatField = "goals" | "assists";

interface PlayerStatsEditorProps {
  players: ReadonlyArray<{ id: string; name: string }>;
  stats: ReadonlyMap<string, { goals: number; assists: number }>;
  onChange: (player: { id: string; name: string }, field: StatField, value: number) => void;
  // Suffixe des libellés accessibles (« , rencontre 2 ») quand plusieurs éditeurs se suivent.
  labelSuffix?: string;
}

// Buteurs et passeurs d'un match : seuls les joueurs concernés apparaissent, ajoutés depuis deux menus déroulants
// (« Ajouter un buteur », « Ajouter un passeur ») au lieu d'une ligne par joueur de la feuille de match.
export function PlayerStatsEditor({ players, stats, onChange, labelSuffix = "" }: PlayerStatsEditorProps) {
  // Joueurs ajoutés pendant la saisie : gardés à l'écran même remis à 0 but et 0 passe, jusqu'au « × ».
  const [added, setAdded] = useState<ReadonlySet<string>>(() => new Set());
  const listed = players.filter((player) => {
    const stat = stats.get(player.id);
    return added.has(player.id) || (stat && (stat.goals > 0 || stat.assists > 0));
  });

  function add(field: StatField, playerId: string) {
    const player = players.find((candidate) => candidate.id === playerId);
    if (!player) return;
    setAdded((current) => new Set(current).add(player.id));
    onChange(player, field, Math.min(matchResultMaxGoals, (stats.get(player.id)?.[field] ?? 0) + 1));
  }

  function remove(player: { id: string; name: string }) {
    setAdded((current) => {
      const next = new Set(current);
      next.delete(player.id);
      return next;
    });
    onChange(player, "goals", 0);
    onChange(player, "assists", 0);
  }

  if (players.length === 0) return null;

  return (
    <div className="player-stats-editor">
      {listed.length > 0 && (
        <table className="match-result-players">
          <thead>
            <tr>
              <th scope="col">Joueur</th>
              <th scope="col">Buts</th>
              <th scope="col">Passes</th>
              <th scope="col">
                <span className="visually-hidden">Retirer</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {listed.map((player) => (
              <tr key={player.id}>
                <th scope="row">{player.name}</th>
                {(["goals", "assists"] as const).map((field) => (
                  <td key={field}>
                    <input
                      aria-label={`${field === "goals" ? "Buts" : "Passes décisives"} de ${player.name}${labelSuffix}`}
                      max={matchResultMaxGoals}
                      min={0}
                      onChange={(event) => onChange(player, field, Math.max(0, Math.min(matchResultMaxGoals, Number(event.target.value) || 0)))}
                      type="number"
                      value={stats.get(player.id)?.[field] ?? 0}
                    />
                  </td>
                ))}
                <td>
                  <button aria-label={`Retirer ${player.name}${labelSuffix}`} className="player-stats-remove" onClick={() => remove(player)} type="button">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="competition-lineup-selects">
        {(["goals", "assists"] as const).map((field) => (
          <label className="match-game-format-picker" key={field}>
            <span>{field === "goals" ? "Ajouter un buteur" : "Ajouter un passeur"}</span>
            <select
              aria-label={`${field === "goals" ? "Ajouter un buteur" : "Ajouter un passeur"}${labelSuffix}`}
              onChange={(event) => {
                add(field, event.target.value);
                event.target.value = "";
              }}
              value=""
            >
              <option value="">Choisir un joueur…</option>
              {players.map((player) => (
                <option key={player.id} value={player.id}>
                  {player.name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
    </div>
  );
}
