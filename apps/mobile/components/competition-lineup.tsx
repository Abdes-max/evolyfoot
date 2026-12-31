import { colors, radii, spacing } from "@evolyfoot/design-tokens";
import {
  addSubstitute,
  assignPlayerToSlot,
  changeCompetitionFormation,
  clearSlot,
  emptyCompetitionLineup,
  formationSlots,
  gameFormats,
  lineupFromTemplate,
  listFormations,
  maxSubstitutes,
  removeSubstitute,
  type CompetitionLineup,
  type GameFormat,
  type MatchPlan,
} from "@evolyfoot/domain";
import { useState } from "react";
import { Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useAuth } from "../lib/auth-context";
import { themedStyles } from "../lib/themed-styles";
import { initials, MatchPitch, pitchStyles } from "./match-pitch";
import { PlayerPicker, type PickablePlayer } from "./player-picker";
import { SelectField, selectInRow } from "./select-field";
import { SnackbarMessage } from "./snackbar";

// Les opérations de composition du domaine travaillent sur un MatchPlan : seuls les champs de la feuille comptent ici.
function asPlan(value: CompetitionLineup): MatchPlan {
  return {
    opponent: "",
    dateLabel: "",
    venue: "home",
    gameFormat: value.gameFormat,
    formationId: value.formationId,
    status: "scheduled",
    lineup: value.lineup,
    captainPlayerId: value.captainPlayerId,
    substitutePlayerIds: value.substitutePlayerIds,
  };
}

function fromPlan(value: CompetitionLineup, plan: MatchPlan): CompetitionLineup {
  return { ...value, lineup: [...plan.lineup], captainPlayerId: plan.captainPlayerId, substitutePlayerIds: [...plan.substitutePlayerIds] };
}

// Composition d'un tournoi ou d'un plateau, comme celle d'un match : format, formation, postes sur
// le terrain, capitaine et banc. Chaque changement est enregistré aussitôt.
export function CompetitionLineupEditor({
  lineupUrl,
  initial,
  defaultGameFormat,
  players,
  readOnly,
  maxBench,
  template,
  startLabel = "Préparer la composition",
}: {
  lineupUrl: string;
  initial: CompetitionLineup | null;
  defaultGameFormat: GameFormat;
  // Joueurs concernés (plus ceux déjà placés s’ils ont été décochés), avec poste et numéro.
  players: readonly PickablePlayer[];
  readOnly?: boolean;
  // Remplaçants au plus (6 pour la compo type) ; par défaut, la limite du format de jeu.
  maxBench?: number;
  // Compo type de l'équipe : point de départ proposé quand la compo est vide.
  template?: CompetitionLineup | null;
  startLabel?: string;
}) {
  const { apiRequest } = useAuth();
  const [value, setValue] = useState<CompetitionLineup>(() => initial ?? emptyCompetitionLineup(defaultGameFormat));
  const [pickerSlotId, setPickerSlotId] = useState<string | null>(null);
  const [benchPicking, setBenchPicking] = useState(false);
  const [error, setError] = useState("");
  // Facultative : rien n'est affiché ni enregistré tant que le coach ne la prépare pas.
  const [started, setStarted] = useState(initial !== null);

  async function persist(next: CompetitionLineup) {
    setError("");
    setValue(next);
    const response = await apiRequest(lineupUrl, { method: "PUT", body: JSON.stringify({ lineup: next }) });
    const body = response ? await response.json().catch(() => null) : null;
    if (!response?.ok) {
      setError(typeof body?.error === "string" ? body.error : "La composition n’a pas été enregistrée, réessaie.");
      return;
    }
    if (body?.lineup) setValue(body.lineup);
  }

  const slots = formationSlots(value.gameFormat, value.formationId);
  const formations = listFormations(value.gameFormat);
  const benchMax = maxBench ?? maxSubstitutes(value.gameFormat);
  const benchSize = Math.max(benchMax, value.substitutePlayerIds.length);
  const nameOf = (playerId: string) =>
    players.find((player) => player.id === playerId)?.name ?? value.lineup.find((assignment) => assignment.playerId === playerId)?.playerName ?? "";

  function assignSlot(slotId: string, playerId: string | null) {
    if (!playerId) {
      void persist(fromPlan(value, clearSlot(asPlan(value), slotId)));
      return;
    }
    const player = players.find((candidate) => candidate.id === playerId);
    if (player) void persist(fromPlan(value, assignPlayerToSlot(asPlan(value), slotId, player)));
  }

  if (!started) {
    return readOnly ? (
      <Text style={styles.hint}>Pas de composition pour cette journée.</Text>
    ) : (
      <View style={styles.wrap}>
        {template ? (
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => {
              setStarted(true);
              void persist(lineupFromTemplate(template, new Set(players.map((player) => player.id))));
            }}
            style={styles.startPrimary}
          >
            <Text style={styles.startPrimaryText}>Partir de la compo type</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity accessibilityRole="button" onPress={() => setStarted(true)} style={styles.start}>
          <Text style={styles.startText}>{template ? "Compo vide" : startLabel}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {!readOnly && (
        <View style={styles.selectRow}>
          <SelectField
            style={selectInRow}
            label="Format de jeu"
            onChange={(next) => {
              const format = Number(next) as GameFormat;
              void persist(changeCompetitionFormation(value, format, listFormations(format)[0]!.id, maxBench));
            }}
            options={gameFormats.map((format) => ({ value: String(format), label: `Foot à ${format}` }))}
            value={String(value.gameFormat)}
          />
          {formations.length > 1 ? (
            <SelectField
              style={selectInRow}
              label="Formation"
              onChange={(formationId) => void persist(changeCompetitionFormation(value, value.gameFormat, formationId, maxBench))}
              options={formations.map((formation) => ({ value: formation.id, label: formation.label }))}
              value={value.formationId}
            />
          ) : null}
        </View>
      )}

      <MatchPitch
        captainPlayerId={value.captainPlayerId}
        lineup={value.lineup}
        onLineupMove={readOnly ? undefined : (lineup) => void persist({ ...value, lineup })}
        numberOf={(playerId) => players.find((player) => player.id === playerId)?.jerseyNumber || null}
        onSlotTap={readOnly ? undefined : setPickerSlotId}
        slots={slots}
      />
      {!readOnly && <Text style={styles.hint}>Touche un poste sur le terrain pour y placer un joueur, le changer ou le retirer.</Text>}

      <View style={styles.bench}>
        <Text style={styles.benchTitle}>Remplaçants{readOnly ? "" : ` (max. ${benchMax})`}</Text>
        <View style={styles.benchRow}>
          {Array.from({ length: benchSize }, (_, index) => {
            const playerId = value.substitutePlayerIds[index];
            const name = playerId ? nameOf(playerId) : "";
            return (
              <TouchableOpacity
                accessibilityLabel={playerId ? `Remplaçant : ${name}` : "Remplaçant : aucun joueur, toucher pour affecter"}
                accessibilityRole="button"
                disabled={readOnly}
                key={index}
                onPress={() =>
                  playerId
                    ? Alert.alert(`Retirer ${name} du banc ?`, undefined, [
                        { text: "Annuler", style: "cancel" },
                        { text: "Retirer", style: "destructive", onPress: () => void persist(fromPlan(value, removeSubstitute(asPlan(value), playerId))) },
                      ])
                    : setBenchPicking(true)
                }
                style={styles.benchItem}
              >
                <View style={[pitchStyles.token, playerId && pitchStyles.tokenFilled]}>
                  <Text style={[pitchStyles.tokenText, playerId && pitchStyles.tokenTextFilled]}>{playerId ? initials(name) : "+"}</Text>
                </View>
                <Text numberOfLines={1} style={[styles.benchName, !playerId && styles.benchNameFree]}>
                  {playerId ? name.split(" ")[0] : "Libre"}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
      <SnackbarMessage kind="error" onShown={setError} text={error} />

      <PlayerPicker
        captainPlayerId={value.captainPlayerId}
        currentPlayerId={value.lineup.find((assignment) => assignment.slotId === pickerSlotId)?.playerId ?? null}
        onClear={() => {
          if (pickerSlotId) assignSlot(pickerSlotId, null);
          setPickerSlotId(null);
        }}
        onClose={() => setPickerSlotId(null)}
        onPick={(playerId) => {
          if (pickerSlotId) assignSlot(pickerSlotId, playerId);
          setPickerSlotId(null);
        }}
        onToggleCaptain={(playerId) => void persist({ ...value, captainPlayerId: value.captainPlayerId === playerId ? null : playerId })}
        players={players}
        statusOf={(playerId) => {
          if (value.lineup.some((assignment) => assignment.playerId === playerId && assignment.slotId !== pickerSlotId)) return "déjà titulaire";
          return value.substitutePlayerIds.includes(playerId) ? "remplaçant" : null;
        }}
        title={`Choisir un joueur${slots.find((slot) => slot.id === pickerSlotId) ? ` · ${slots.find((slot) => slot.id === pickerSlotId)!.roleLabel}` : ""}`}
        visible={pickerSlotId !== null}
      />
      <PlayerPicker
        onClose={() => setBenchPicking(false)}
        onPick={(playerId) => {
          const player = players.find((candidate) => candidate.id === playerId);
          if (player && value.substitutePlayerIds.length < benchMax) void persist(fromPlan(value, addSubstitute(asPlan(value), player)));
          setBenchPicking(false);
        }}
        players={players.filter((player) => !value.substitutePlayerIds.includes(player.id))}
        statusOf={(playerId) => (value.lineup.some((assignment) => assignment.playerId === playerId) ? "déjà titulaire" : null)}
        title="Choisir un remplaçant"
        visible={benchPicking}
      />
    </View>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    selectRow: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginBottom: 12 },
    wrap: { gap: spacing.md },
    hint: { fontSize: 12, color: colors.muted },
    start: { minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, borderWidth: 1, borderColor: colors.primary },
    startText: { color: colors.primary, fontSize: 13, fontWeight: "800" },
    startPrimary: { minHeight: 46, alignItems: "center", justifyContent: "center", borderRadius: radii.sm, backgroundColor: colors.primary },
    startPrimaryText: { color: colors.primaryInk, fontSize: 13, fontWeight: "900" },
    bench: { padding: spacing.md, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.paper },
    benchTitle: { color: colors.ink, fontSize: 15, fontWeight: "800", marginBottom: spacing.sm },
    benchRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    benchItem: { width: 64, alignItems: "center", gap: 4 },
    benchName: { maxWidth: 64, color: colors.ink, fontSize: 12, fontWeight: "800" },
    benchNameFree: { color: colors.muted, fontWeight: "700" },
    error: { color: colors.danger, fontSize: 12, fontWeight: "700" },
  }),
);
