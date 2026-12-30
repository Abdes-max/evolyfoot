"use client";

import {
  clampToPitch,
  hasFreePositions,
  lineupPosition,
  moveOnPitch,
  pitchView,
  projectPitch,
  resetPositions,
  unprojectPitch,
  type MatchLineupAssignment,
  type MatchLineupSlot,
  type PitchPoint,
} from "@evolyfoot/domain";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { PitchTurf } from "./pitch-turf";
import { PlayerPicker, type PickablePlayer } from "./player-picker";

type RosterPlayer = PickablePlayer;

interface MatchPitchProps {
  slots: ReadonlyArray<MatchLineupSlot>;
  lineup: ReadonlyArray<MatchLineupAssignment>;
  captainPlayerId: string | null;
  // Effectif complet (poste, numéro, photo) pour la fenêtre de choix et les numéros sur le terrain.
  roster?: ReadonlyArray<RosterPlayer>;
  // Remplaçants actuels, signalés dans la fenêtre de choix.
  substitutePlayerIds?: ReadonlyArray<string>;
  // Affecte (ou change) le joueur d'un poste.
  onSlotAssign?: (slotId: string, playerId: string) => void;
  // Vide le poste (bouton « Retirer du poste » de la fenêtre de choix).
  onSlotClear?: (slotId: string) => void;
  // Nomme (ou retire) le capitaine depuis la fenêtre de choix ; `null` retire le brassard.
  onCaptainChange?: (playerId: string | null) => void;
  // Enregistre les joueurs déplacés à la main ; absent, le terrain ne se débloque pas.
  onLineupMove?: (lineup: MatchLineupAssignment[]) => void;
}

const arrowMoves: Record<string, PitchPoint> = {
  ArrowLeft: { x: -6, y: 0 },
  ArrowRight: { x: 6, y: 0 },
  ArrowUp: { x: 0, y: -6 },
  ArrowDown: { x: 0, y: 6 },
};

// Réutilisé par les pastilles rondes du banc (match-prep-view.tsx), qui montrent des initiales
// plutôt que le prénom entier.
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "?";
  }
  return parts
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

// Prénom affiché sous une pastille ; le nom complet reste dans son libellé.
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

// Même langage visuel que les schémas tactiques de la bibliothèque (TacticalDiagramView), un
// terrain vertical plutôt qu'une zone d'entraînement horizontale : plus lisible sur un écran de
// téléphone en portrait pour une composition complète (gardien à but).
//
// Toucher un poste sur le terrain ouvre la fenêtre « Choisir un joueur »
// (player-picker.tsx) : recherche, poste et numéro de chaque joueur. Un poste occupé affiche le
// numéro de maillot du joueur (ses initiales à défaut), un poste libre un « + ».
//
// « Débloquer » permet de faire glisser les joueurs où l'on veut (ou de les déplacer aux flèches du clavier).
export function MatchPitch({
  slots,
  lineup,
  captainPlayerId,
  roster = [],
  substitutePlayerIds = [],
  onSlotAssign,
  onSlotClear,
  onCaptainChange,
  onLineupMove,
}: MatchPitchProps) {
  const readOnly = !onSlotAssign;
  const [pickingSlotId, setPickingSlotId] = useState<string | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  // Joueur en cours de déplacement : enregistré seulement au relâchement.
  const [dragging, setDragging] = useState<(PitchPoint & { slotId: string }) | null>(null);
  const tokensRef = useRef<HTMLDivElement>(null);
  const canUnlock = Boolean(onLineupMove) && lineup.length > 0;
  const free = canUnlock && unlocked;
  const playerById = new Map(roster.map((player) => [player.id, player]));
  const pickingSlot = slots.find((slot) => slot.id === pickingSlotId) ?? null;
  const pickingAssignment = pickingSlot ? lineup.find((candidate) => candidate.slotId === pickingSlot.id) : undefined;

  function tokenText(assignment: MatchLineupAssignment): string {
    return playerById.get(assignment.playerId)?.jerseyNumber || initials(assignment.playerName);
  }

  function pointAt(event: PointerEvent): PitchPoint {
    const box = tokensRef.current!.getBoundingClientRect();
    return clampToPitch(
      unprojectPitch({
        x: ((event.clientX - box.left) / box.width) * pitchView.width,
        y: ((event.clientY - box.top) / box.height) * pitchView.height,
      }),
    );
  }

  function endDrag() {
    if (dragging) onLineupMove?.(moveOnPitch(lineup, dragging.slotId, dragging));
    setDragging(null);
  }

  function moveWithKeys(event: KeyboardEvent, slotId: string, from: PitchPoint) {
    const move = arrowMoves[event.key];
    if (!move) return;
    event.preventDefault();
    onLineupMove?.(moveOnPitch(lineup, slotId, { x: from.x + move.x, y: from.y + move.y }));
  }

  function statusOf(playerId: string): string | null {
    const elsewhere = lineup.find((candidate) => candidate.playerId === playerId && candidate.slotId !== pickingSlotId);
    if (elsewhere) return "déjà titulaire";
    return substitutePlayerIds.includes(playerId) ? "remplaçant" : null;
  }

  return (
    <div>
      {canUnlock && (
        <div className="match-pitch-tools">
          <button aria-pressed={unlocked} className="match-details-save" onClick={() => setUnlocked(!unlocked)} type="button">
            {unlocked ? "Bloquer les positions" : "Débloquer les positions"}
          </button>
          {unlocked && (
            <button className="match-details-save" disabled={!hasFreePositions(lineup)} onClick={() => onLineupMove?.(resetPositions(lineup))} type="button">
              Replacer selon la formation
            </button>
          )}
        </div>
      )}
      {free && <p className="match-slot-hint">Fais glisser un joueur où tu veux. Bloque ensuite les positions pour changer de joueur.</p>}
      <div className={free ? "match-pitch unlocked" : "match-pitch"}>
        <svg aria-hidden="true" preserveAspectRatio="xMidYMid meet" viewBox={`0 0 ${pitchView.width} ${pitchView.height}`}>
          <PitchTurf />
        </svg>
        <div aria-label="Composition sur le terrain" className="match-pitch-tokens" ref={tokensRef} role="group">
          {slots.map((slot) => {
            const assignment = lineup.find((candidate) => candidate.slotId === slot.id);
            const isCaptain = Boolean(assignment && assignment.playerId === captainPlayerId);
            const point = dragging?.slotId === slot.id ? dragging : lineupPosition(slot, assignment);
            const shown = projectPitch(point);
            const style = {
              left: `${(shown.x / pitchView.width) * 100}%`,
              top: `${(shown.y / pitchView.height) * 100}%`,
              // Le joueur le plus haut passe devant : son prénom, écrit dessous, n'est jamais caché par une pastille voisine.
              zIndex: Math.round(pitchView.height - shown.y),
            };
            const action = readOnly ? "" : free ? (assignment ? ", faire glisser ou utiliser les flèches" : "") : ", toucher pour affecter";
            const label = `${slot.roleLabel} : ${assignment ? assignment.playerName : "aucun joueur"}${action}`;
            return (
              <div className={assignment ? "match-pitch-token filled" : "match-pitch-token empty"} key={slot.id} style={style}>
                {readOnly ? (
                  <span aria-label={label} className="match-pitch-token-face" role="img">
                    {assignment ? tokenText(assignment) : slot.roleLabel.slice(0, 1)}
                  </span>
                ) : free && assignment ? (
                  <button
                    aria-label={label}
                    className="match-pitch-token-face"
                    onKeyDown={(event) => moveWithKeys(event, slot.id, point)}
                    onPointerCancel={() => setDragging(null)}
                    onPointerDown={(event) => {
                      event.currentTarget.setPointerCapture(event.pointerId);
                      setDragging({ slotId: slot.id, x: point.x, y: point.y });
                    }}
                    onPointerMove={(event) => dragging?.slotId === slot.id && setDragging({ slotId: slot.id, ...pointAt(event) })}
                    onPointerUp={endDrag}
                    type="button"
                  >
                    {tokenText(assignment)}
                  </button>
                ) : (
                  <button aria-label={label} disabled={free} className="match-pitch-token-face" onClick={() => setPickingSlotId(slot.id)} type="button">
                    {assignment ? tokenText(assignment) : "+"}
                  </button>
                )}
                {isCaptain && <span className="match-pitch-captain">C</span>}
                <span aria-hidden="true" className="match-pitch-token-name">
                  {assignment ? firstName(assignment.playerName) : slot.roleLabel.replace(/ \d+$/, "")}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {pickingSlot && onSlotAssign && (
        <PlayerPicker
          currentPlayerId={pickingAssignment?.playerId ?? null}
          currentPlayerName={pickingAssignment?.playerName}
          onClear={
            onSlotClear
              ? () => {
                  onSlotClear(pickingSlot.id);
                  setPickingSlotId(null);
                }
              : undefined
          }
          onClose={() => setPickingSlotId(null)}
          onPick={(playerId) => {
            onSlotAssign(pickingSlot.id, playerId);
            setPickingSlotId(null);
          }}
          players={roster}
          captainPlayerId={captainPlayerId}
          onToggleCaptain={onCaptainChange ? (playerId) => onCaptainChange(captainPlayerId === playerId ? null : playerId) : undefined}
          statusOf={statusOf}
          title={`Choisir un joueur · ${pickingSlot.roleLabel}`}
        />
      )}
    </div>
  );
}
