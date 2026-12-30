import { colors, radii } from "@evolyfoot/design-tokens";
import {
  clampToPitch,
  hasFreePositions,
  lineupPosition,
  moveOnPitch,
  pitchColors,
  pitchView,
  projectPitch,
  resetPositions,
  unprojectPitch,
  type MatchLineupAssignment,
  type MatchLineupSlot,
  type PitchPoint,
} from "@evolyfoot/domain";
import { useState } from "react";
import { Platform, StyleSheet, Text, TouchableOpacity, View, type GestureResponderEvent, type ViewStyle } from "react-native";
import Svg from "react-native-svg";
import { themedStyles } from "../lib/themed-styles";
import { PitchTurf } from "./pitch-turf";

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

// Positions dérivées de la formation choisie (formationSlots) -- pas de dépendance SVG
// (react-native-svg n'est pas installée dans ce projet), un terrain vertical en `View`
// positionnées en pourcentage sur un repère 300x460 fait tout aussi bien l'affaire, dans le même
// esprit que les schémas tactiques web (TacticalDiagramView). Chaque poste est une vraie
// TouchableOpacity : toucher un poste directement sur le terrain ouvre le même sélecteur que la
// liste juste en dessous.
//
// « Débloquer » permet de faire glisser les joueurs où l'on veut, comme sur le web.
export function MatchPitch({
  slots,
  lineup,
  captainPlayerId,
  numberOf,
  onSlotTap,
  onLineupMove,
}: {
  slots: readonly MatchLineupSlot[];
  lineup: readonly MatchLineupAssignment[];
  captainPlayerId: string | null;
  numberOf: (playerId: string) => string | null;
  onSlotTap?: (slotId: string) => void;
  // Enregistre les joueurs déplacés à la main ; absent, le terrain ne se débloque pas.
  onLineupMove?: (lineup: MatchLineupAssignment[]) => void;
}) {
  const [unlocked, setUnlocked] = useState(false);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const canUnlock = Boolean(onLineupMove) && lineup.length > 0;
  const free = canUnlock && unlocked;

  return (
    <View>
      {canUnlock ? (
        <View style={pitchStyles.tools}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: unlocked }}
            onPress={() => setUnlocked(!unlocked)}
            style={[pitchStyles.tool, unlocked && pitchStyles.toolActive]}
          >
            <Text style={[pitchStyles.toolText, unlocked && pitchStyles.toolTextActive]}>{unlocked ? "Bloquer les positions" : "Débloquer les positions"}</Text>
          </TouchableOpacity>
          {unlocked ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: !hasFreePositions(lineup) }}
              disabled={!hasFreePositions(lineup)}
              onPress={() => onLineupMove?.(resetPositions(lineup))}
              style={[pitchStyles.tool, !hasFreePositions(lineup) && pitchStyles.slotDimmed]}
            >
              <Text style={pitchStyles.toolText}>Replacer selon la formation</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {free ? <Text style={pitchStyles.toolHint}>Fais glisser un joueur où tu veux. Bloque ensuite les positions pour changer de joueur.</Text> : null}
      <View onLayout={(event) => setSize(event.nativeEvent.layout)} style={[pitchStyles.pitch, free && pitchStyles.pitchFree]}>
        <Svg height="100%" pointerEvents="none" style={StyleSheet.absoluteFill} viewBox={`0 0 ${pitchView.width} ${pitchView.height}`} width="100%">
          <PitchTurf />
        </Svg>
        {slots.map((slot) => {
          const assignment = lineup.find((candidate) => candidate.slotId === slot.id);
          const isCaptain = Boolean(assignment && assignment.playerId === captainPlayerId);
          const label = assignment ? `${slot.roleLabel} : ${assignment.playerName}${isCaptain ? ", capitaine" : ""}` : `${slot.roleLabel} : aucun joueur`;
          return (
            <PitchToken
              key={slot.id}
              label={free ? label : `${label}, toucher pour ${assignment ? "changer ou retirer" : "affecter"}`}
              name={assignment ? assignment.playerName.split(" ")[0]! : slot.roleLabel.replace(/ \d+$/, "")}
              onMove={free && assignment ? (point) => onLineupMove?.(moveOnPitch(lineup, slot.id, point)) : undefined}
              onTap={free || !onSlotTap ? undefined : () => onSlotTap(slot.id)}
              point={lineupPosition(slot, assignment)}
              size={size}
              state={assignment ? "filled" : free ? "dimmed" : "empty"}
              text={assignment ? (numberOf(assignment.playerId) ?? initials(assignment.playerName)) : onSlotTap ? "+" : slot.roleLabel.slice(0, 1)}
              captain={isCaptain}
            />
          );
        })}
      </View>
    </View>
  );
}

// Dans un navigateur, seul ce style empêche la page de défiler sous le doigt ; sur iOS et Android, le geste suffit.
const noBrowserScroll = Platform.OS === "web" ? ({ touchAction: "none" } as ViewStyle) : null;

const nudge = 12;
const nudges: Record<string, PitchPoint> = {
  gauche: { x: -nudge, y: 0 },
  droite: { x: nudge, y: 0 },
  haut: { x: 0, y: -nudge },
  bas: { x: 0, y: nudge },
};

// Pastille agrandie (numéro ou initiales) et prénom du joueur juste en dessous ; se déplace au doigt si `onMove` est fourni.
function PitchToken({
  point,
  size,
  label,
  name,
  text,
  state,
  captain,
  onTap,
  onMove,
}: {
  point: PitchPoint;
  size: { width: number; height: number };
  label: string;
  name: string;
  text: string;
  state: "filled" | "empty" | "dimmed";
  captain: boolean;
  onTap?: () => void;
  onMove?: (point: PitchPoint) => void;
}) {
  const filled = state === "filled";
  // Glisser en cours : point de départ du doigt et place affichée, enregistrée seulement au relâchement.
  const [drag, setDrag] = useState<{ fromX: number; fromY: number; at: PitchPoint } | null>(null);
  const start = projectPitch(point);
  const shown = projectPitch(drag?.at ?? point);
  const dragTo = (event: GestureResponderEvent) =>
    drag &&
    setDrag({
      ...drag,
      at: clampToPitch(
        unprojectPitch({
          x: start.x + ((event.nativeEvent.pageX - drag.fromX) / size.width) * pitchView.width,
          y: start.y + ((event.nativeEvent.pageY - drag.fromY) / size.height) * pitchView.height,
        }),
      ),
    });
  const position = {
    left: `${(shown.x / pitchView.width) * 100}%`,
    top: `${(shown.y / pitchView.height) * 100}%`,
    // Le joueur le plus haut passe devant : son prénom, écrit dessous, n'est jamais caché par une pastille voisine.
    zIndex: Math.round(pitchView.height - shown.y),
  } as const;
  const face = (
    <>
      <Text style={[pitchStyles.tokenText, filled && pitchStyles.tokenTextFilled]}>{text}</Text>
      {captain && <Text style={pitchStyles.captainBadge}>C</Text>}
    </>
  );
  return (
    <View style={[pitchStyles.slot, position, state === "dimmed" && pitchStyles.slotDimmed, drag && pitchStyles.slotDragged]}>
      {onMove ? (
        <View
          onMoveShouldSetResponder={() => true}
          onResponderGrant={(event) => {
            setDrag({ fromX: event.nativeEvent.pageX, fromY: event.nativeEvent.pageY, at: point });
            return true;
          }}
          onResponderMove={dragTo}
          onResponderRelease={() => {
            if (drag && (drag.at.x !== point.x || drag.at.y !== point.y)) onMove(drag.at);
            setDrag(null);
          }}
          onResponderTerminate={() => setDrag(null)}
          // La page ne reprend pas la main pour défiler pendant qu'un joueur est déplacé.
          onResponderTerminationRequest={() => false}
          onStartShouldSetResponder={() => true}
          accessibilityActions={Object.keys(nudges).map((direction) => ({
            name: direction,
            label: `Déplacer vers ${direction === "haut" || direction === "bas" ? "le " : "la "}${direction}`,
          }))}
          accessibilityLabel={`${label}, faire glisser pour déplacer`}
          accessible
          onAccessibilityAction={(event) => {
            const move = nudges[event.nativeEvent.actionName];
            if (move) onMove(clampToPitch({ x: point.x + move.x, y: point.y + move.y }));
          }}
          style={[pitchStyles.token, pitchStyles.tokenFilled, noBrowserScroll]}
        >
          {face}
        </View>
      ) : (
        <TouchableOpacity
          accessibilityLabel={label}
          accessibilityRole="button"
          disabled={!onTap}
          onPress={onTap}
          style={[pitchStyles.token, filled && pitchStyles.tokenFilled]}
        >
          {face}
        </TouchableOpacity>
      )}
      <Text numberOfLines={1} style={[pitchStyles.slotName, !filled && pitchStyles.slotNameFree]}>
        {name}
      </Text>
    </View>
  );
}

export const pitchStyles = themedStyles(() =>
  StyleSheet.create({
    pitch: {
      width: "100%",
      aspectRatio: pitchView.width / pitchView.height,
      backgroundColor: pitchColors.surround,
      borderRadius: radii.lg,
      borderWidth: 1.5,
      borderColor: "rgba(255,255,255,.14)",
      overflow: "hidden",
    },
    pitchFree: { borderColor: colors.primary },
    tools: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 },
    tool: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: 14,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    toolActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    toolText: { color: colors.ink, fontSize: 13, fontWeight: "800" },
    toolTextActive: { color: colors.primaryInk },
    toolHint: { color: colors.muted, fontSize: 12.5, marginBottom: 10 },
    slotDimmed: { opacity: 0.45 },
    slotDragged: { zIndex: pitchView.height + 1, elevation: 8 },
    slot: { position: "absolute", width: 92, marginLeft: -46, marginTop: -28, alignItems: "center", gap: 4 },
    slotName: { maxWidth: 92, color: "#f4f6f9", fontSize: 12, fontWeight: "800", textShadowColor: "rgba(0,0,0,.85)", textShadowRadius: 4 },
    slotNameFree: { color: "#f4f6f9", fontWeight: "700" },
    token: {
      width: 56,
      height: 56,
      borderRadius: 28,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: colors.line,
    },
    // Ombre portée sur la pelouse, comme sur le web.
    tokenFilled: {
      backgroundColor: colors.primary,
      borderColor: "#8be0fb",
      shadowColor: "#000000",
      shadowOpacity: 0.35,
      shadowRadius: 5,
      shadowOffset: { width: 0, height: 3 },
      elevation: 4,
    },
    tokenText: { color: colors.ink, fontSize: 19, fontWeight: "900" },
    tokenTextFilled: { color: colors.primaryInk },
    captainBadge: { position: "absolute", top: -6, right: -6, color: colors.warn, fontSize: 14, fontWeight: "900" },
  }),
);
