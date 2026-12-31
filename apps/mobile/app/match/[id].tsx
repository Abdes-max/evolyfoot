import { colors, radii, spacing, fonts } from "@evolyfoot/design-tokens";
import {
  addSubstitute,
  assignPlayerToSlot,
  canFinalizeMatchPlan,
  validateMatchPlan,
  clearSlot,
  concernedPlayers,
  formationSlots,
  listFormations,
  maxSubstitutes,
  removeSubstitute,
} from "@evolyfoot/domain";
import type { GameFormat, MatchPlan, MatchVenue, PlayerSelection } from "@evolyfoot/domain";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { CollapsibleSection } from "../../components/collapsible-section";
import { ConcernedPlayersPicker } from "../../components/concerned-players-picker";
import { CancelEventPanel, CancelledBanner } from "../../components/cancel-event-panel";
import { ConvocationActions } from "../../components/convocation-actions";
import { MatchAnalysis } from "../../components/match-analysis";
import { MatchClockPanel } from "../../components/match-clock";
import { initials, MatchPitch, pitchStyles } from "../../components/match-pitch";
import { MatchResultForm } from "../../components/match-result-form";
import { PlayerPicker } from "../../components/player-picker";
import { SelectField, selectInRow } from "../../components/select-field";
import { PlaceInput } from "../../components/place-input";
import { TimeField } from "../../components/date-time-field";
import { MeetingOffsetPicker } from "../../components/meeting-offset-picker";
import { MatchConvocationPlanning } from "../../components/match-convocation-planning";
import { withTimes } from "../../lib/competitions";
import { useAuth, type MobileMatch } from "../../lib/auth-context";
import { selectionSummary } from "../../lib/selection-summary";
import { themedStyles } from "../../lib/themed-styles";
import { PagePhoto } from "../../components/page-photo";
import { PHOTO_TITLE_WIDTH, usePhotoHeaderHeight } from "../../lib/photo-header";
import { SnackbarMessage } from "../../components/snackbar";

const venueLabel: Record<MatchVenue, string> = { home: "Domicile", away: "Extérieur" };

function toMatchPlan(match: MobileMatch): MatchPlan {
  return {
    opponent: match.opponent,
    dateLabel: match.dateLabel,
    venue: match.venue,
    gameFormat: match.gameFormat as GameFormat,
    formationId: match.formationId,
    status: match.status,
    lineup: match.lineup,
    captainPlayerId: match.captainPlayerId,
    substitutePlayerIds: match.substitutePlayerIds,
  };
}

export default function MatchDetailScreen() {
  const headerHeight = usePhotoHeaderHeight();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { roster, getMatch, updateMatchLineup, changeMatchFormation, markMatchPlayed, apiRequest } = useAuth();
  const [match, setMatch] = useState<MobileMatch | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [finalizing, setFinalizing] = useState(false);
  const [pickerSlotId, setPickerSlotId] = useState<string | null>(null);
  const [benchPicking, setBenchPicking] = useState(false);
  const scrollRef = useRef<ScrollView>(null);
  const [location, setLocation] = useState("");
  const [infoFeedback, setInfoFeedback] = useState("");
  const [removing, setRemoving] = useState(false);
  const [endTime, setEndTime] = useState<string | null>(null);
  const [meetingOffsetMinutes, setMeetingOffsetMinutes] = useState<number | null>(null);
  const [selection, setSelection] = useState<PlayerSelection>(null);
  const [selectionFeedback, setSelectionFeedback] = useState("");

  useEffect(() => {
    (async () => {
      const result = await getMatch(id);
      if (!result.ok) {
        setLoadError(result.error);
        return;
      }
      setMatch(result.match);
      setLocation(result.match.location ?? "");
      setEndTime(result.match.endTime ?? null);
      setMeetingOffsetMinutes(result.match.meetingOffsetMinutes ?? null);
      setSelection(result.match.selectedPlayerIds ?? null);
    })();
  }, [id, getMatch]);

  // Relit le match après l'envoi d'une convocation : date d'envoi et réponses.
  async function refreshMatch() {
    const result = await getMatch(id);
    if (result.ok)
      setMatch((current) =>
        current
          ? {
              ...current,
              convokedAt: result.match.convokedAt,
              convocationScheduledAt: result.match.convocationScheduledAt,
              attendance: result.match.attendance,
            }
          : result.match,
      );
  }

  // Infos pratiques (lieu, heure de fin, rendez-vous) : un seul enregistrement, même route que la
  // fiche match du web. Un match du flux garde le lieu et l'heure de fin du calendrier.
  async function saveInfo(editTimes: boolean) {
    if (!match) return;
    setInfoFeedback("");
    const payload: Record<string, unknown> = {};
    if (!match.fromFeed) payload.location = location.trim() || null;
    if (editTimes) {
      payload.meetingOffsetMinutes = meetingOffsetMinutes;
      if (!match.fromFeed) payload.endTime = endTime;
    }
    const response = await apiRequest(`/api/matches/${encodeURIComponent(id)}/details`, { method: "PATCH", body: JSON.stringify(payload) });
    const body = await response?.json().catch(() => null);
    if (!response?.ok || !body?.match) {
      setInfoFeedback(typeof body?.error === "string" ? body.error : "Les infos n’ont pas été enregistrées, réessaie.");
      return;
    }
    setMatch((current) =>
      current
        ? {
            ...current,
            location: body.match.location ?? null,
            endTime: body.match.endTime ?? null,
            meetingOffsetMinutes: body.match.meetingOffsetMinutes ?? null,
          }
        : current,
    );
    setInfoFeedback("Infos enregistrées.");
  }

  async function removeMatch() {
    setRemoving(true);
    setSaveError("");
    const response = await apiRequest(`/api/matches/${encodeURIComponent(id)}`, { method: "DELETE" });
    setRemoving(false);
    if (!response?.ok) {
      const body = await response?.json().catch(() => null);
      setSaveError(typeof body?.error === "string" ? body.error : "Le match n’a pas été supprimé, réessaie.");
      return;
    }
    router.replace("/match");
  }

  // Joueurs concernés : même route que la fiche match du web ; seuls eux entrent dans la composition.
  async function saveSelection() {
    setSelectionFeedback("");
    const response = await apiRequest(`/api/matches/${encodeURIComponent(id)}/details`, {
      method: "PATCH",
      body: JSON.stringify({ selectedPlayerIds: selection }),
    });
    const body = response?.ok ? await response.json().catch(() => null) : null;
    if (!body?.match) {
      setSelectionFeedback("Les joueurs concernés n’ont pas été enregistrés, réessaie.");
      return;
    }
    setMatch((current) => (current ? { ...current, selectedPlayerIds: body.match.selectedPlayerIds ?? null } : current));
    setSelectionFeedback("Joueurs concernés enregistrés.");
  }

  async function persist(nextMatch: MobileMatch) {
    setSaveError("");
    setMatch(nextMatch);
    const result = await updateMatchLineup(id, nextMatch.lineup, nextMatch.captainPlayerId, nextMatch.substitutePlayerIds);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setMatch(result.match);
  }

  function assignSlot(slotId: string, playerId: string | null) {
    if (!match) {
      return;
    }
    if (!playerId) {
      const plan = clearSlot(toMatchPlan(match), slotId);
      persist({ ...match, lineup: [...plan.lineup], captainPlayerId: plan.captainPlayerId });
      return;
    }
    const player = roster.find((candidate) => candidate.id === playerId);
    if (!player) {
      return;
    }
    const plan = assignPlayerToSlot(toMatchPlan(match), slotId, player);
    persist({ ...match, lineup: [...plan.lineup], captainPlayerId: plan.captainPlayerId });
  }

  // Banc des remplaçants (même principe que le web, match-prep-view.tsx) : un joueur placé sur le
  // banc quitte son poste de titulaire.
  function addToBench(playerId: string) {
    if (!match) return;
    const player = roster.find((candidate) => candidate.id === playerId);
    if (!player) return;
    const plan = addSubstitute(toMatchPlan(match), player);
    persist({ ...match, lineup: [...plan.lineup], captainPlayerId: plan.captainPlayerId, substitutePlayerIds: [...plan.substitutePlayerIds] });
  }

  function removeFromBench(playerId: string) {
    if (!match) return;
    const plan = removeSubstitute(toMatchPlan(match), playerId);
    persist({ ...match, substitutePlayerIds: [...plan.substitutePlayerIds] });
  }

  function setCaptain(playerId: string | null) {
    if (!match) {
      return;
    }
    persist({ ...match, captainPlayerId: playerId });
  }

  async function changeFormation(formationId: string) {
    if (!match || formationId === match.formationId) {
      return;
    }
    setSaveError("");
    const result = await changeMatchFormation(id, formationId);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setMatch(result.match);
  }

  async function finalize() {
    setFinalizing(true);
    setSaveError("");
    const result = await markMatchPlayed(id);
    setFinalizing(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    // Reste sur la fiche : le résultat (score, buteurs, passeurs) se saisit tout de suite, l'observation ensuite.
    setMatch(result.match);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  }

  async function reopen() {
    setFinalizing(true);
    setSaveError("");
    const result = await markMatchPlayed(id, false);
    setFinalizing(false);
    if (!result.ok) {
      setSaveError(result.error);
      return;
    }
    setMatch(result.match);
  }

  if (loadError) {
    return (
      <SafeAreaView style={styles.safe}>
        <View style={[styles.page, { paddingTop: headerHeight }]}>
          <Text style={styles.fieldError}>{loadError}</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!match) {
    return <SafeAreaView style={styles.safe} />;
  }

  const gameFormat = match.gameFormat as GameFormat;
  const formations = listFormations(gameFormat);
  const slots = formationSlots(gameFormat, match.formationId);
  const readOnly = match.status === "played";
  // Match annulé : plus de convocation, de composition ni de « joué » tant qu'il n'est pas rétabli.
  const cancelled = Boolean(match.cancelledAt);
  const locked = readOnly || cancelled;
  const canFinalize = canFinalizeMatchPlan(toMatchPlan(match));
  // Ce qui manque pour pouvoir marquer le match comme joué (adversaire, date).
  const missing = Object.values(validateMatchPlan(toMatchPlan(match)));
  // Joueurs de la feuille de match, titulaires puis remplaçants : ceux à qui attribuer buts et passes.
  const sheetPlayers = [
    ...match.lineup.map((assignment) => ({ id: assignment.playerId, name: assignment.playerName })),
    ...match.substitutePlayerIds.flatMap((playerId) => {
      const player = roster.find((candidate) => candidate.id === playerId);
      return player ? [{ id: player.id, name: player.name }] : [];
    }),
  ].filter((player, index, all) => all.findIndex((other) => other.id === player.id) === index);
  // Sans composition préparée, buts et passes s'attribuent parmi les joueurs concernés.
  const resultPlayers =
    sheetPlayers.length > 0 ? sheetPlayers : concernedPlayers(roster, match.selectedPlayerIds ?? null).map((player) => ({ id: player.id, name: player.name }));

  return (
    <SafeAreaView style={styles.safe}>
      <PagePhoto />
      <ScrollView contentContainerStyle={[styles.page, { paddingTop: headerHeight }]} ref={scrollRef}>
        <Text style={styles.step}>{cancelled ? "MATCH" : match.status === "played" ? "MATCH JOUÉ" : "PRÉPARATION DU MATCH"}</Text>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{match.opponent}</Text>
          {match.fromFeed ? (
            <View style={styles.feedBadge}>
              <Text style={styles.feedBadgeText}>Calendrier</Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.body, styles.headLine]}>
          {withTimes(match.dateLabel, match.kickoffTime, match.endTime)} · {venueLabel[match.venue]} · Foot à {match.gameFormat}
        </Text>

        {cancelled ? <CancelledBanner note={match.cancellationNote} /> : null}

        {(() => {
          // Infos pratiques : lieu (modifiable même après le match), heure de fin et rendez-vous
          // (avant le match seulement), un seul bouton qui n'apparaît que s'il y a un changement.
          const editTimes = !cancelled && match.status !== "played";
          const editLocation = !cancelled && !match.fromFeed;
          const dirty =
            (editLocation && location.trim() !== (match.location ?? "")) ||
            (editTimes && !match.fromFeed && endTime !== (match.endTime ?? null)) ||
            (editTimes && meetingOffsetMinutes !== (match.meetingOffsetMinutes ?? null));
          return (
            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>Infos pratiques</Text>
              {match.fromFeed ? <Text style={styles.sectionHint}>Date, heure de fin et lieu viennent du calendrier abonné.</Text> : null}
              <Text style={styles.locationLabel}>Lieu</Text>
              {editLocation ? (
                <PlaceInput
                  onChange={(value) => {
                    setLocation(value);
                    setInfoFeedback("");
                  }}
                  value={location}
                />
              ) : (
                <Text style={styles.readonlyValue}>{location || "Lieu non renseigné"}</Text>
              )}
              {editTimes && !match.fromFeed ? (
                <>
                  <Text style={styles.locationLabel}>Heure de fin</Text>
                  <TimeField
                    label="Heure de fin du match"
                    onChange={(value) => {
                      setEndTime(value);
                      setInfoFeedback("");
                    }}
                    value={endTime}
                  />
                </>
              ) : null}
              {editTimes ? (
                <>
                  <Text style={styles.locationLabel}>Rendez-vous des joueurs</Text>
                  <MeetingOffsetPicker
                    onChange={(value) => {
                      setMeetingOffsetMinutes(value);
                      setInfoFeedback("");
                    }}
                    value={meetingOffsetMinutes}
                  />
                </>
              ) : null}
              {dirty ? (
                <TouchableOpacity accessibilityRole="button" onPress={() => void saveInfo(editTimes)} style={styles.locationSave}>
                  <Text style={styles.locationSaveText}>Enregistrer</Text>
                </TouchableOpacity>
              ) : null}
              <SnackbarMessage onShown={setInfoFeedback} text={infoFeedback} />
            </View>
          );
        })()}

        {!locked && (
          <View style={styles.concerned}>
            <CollapsibleSection summary={selectionSummary(selection, roster.length)} title="Joueurs concernés">
              <ConcernedPlayersPicker
                hint="Seuls les joueurs cochés voient le match, reçoivent la convocation et entrent dans la composition."
                onChange={(value) => {
                  setSelection(value);
                  setSelectionFeedback("");
                }}
                roster={roster}
                value={selection}
              />
            </CollapsibleSection>
            {JSON.stringify(selection) !== JSON.stringify(match.selectedPlayerIds ?? null) && (
              <TouchableOpacity accessibilityRole="button" disabled={selection?.length === 0} onPress={saveSelection} style={styles.locationSave}>
                <Text style={styles.locationSaveText}>Enregistrer les joueurs concernés</Text>
              </TouchableOpacity>
            )}
            <SnackbarMessage onShown={setSelectionFeedback} text={selectionFeedback} />
          </View>
        )}

        <View style={styles.concerned}>
          {/* Annulé : ni convocation, ni présents / absents. */}
          {cancelled ? null : (
            <ConvocationActions
              attendance={match.attendance}
              canSend={!locked}
              convokeUrl={`/api/matches/${encodeURIComponent(match.id)}/convoke`}
              convokedAt={match.convokedAt ?? null}
              onAttendanceSaved={(body) => {
                const saved = body.match as { attendance?: MobileMatch["attendance"] } | undefined;
                setMatch((current) => (current && saved ? { ...current, attendance: saved.attendance } : current));
              }}
              onSent={refreshMatch}
              roster={roster}
              scheduledText={
                match.visibleBeforeConvocation
                  ? "Les joueurs concernés voient le match sans pouvoir répondre tant que la convocation n’est pas envoyée."
                  : "Les joueurs ne voient pas encore le match : il apparaîtra à l’envoi de la convocation."
              }
              selectedPlayerIds={match.selectedPlayerIds}
              validateUrl={readOnly ? `/api/matches/${encodeURIComponent(match.id)}/attendance` : undefined}
            />
          )}
          {!cancelled && !locked && !match.convokedAt ? (
            <MatchConvocationPlanning
              matchId={match.id}
              onChange={(state) => setMatch((current) => (current ? { ...current, ...state } : current))}
              value={{ visibleBeforeConvocation: match.visibleBeforeConvocation === true, convocationScheduledAt: match.convocationScheduledAt ?? null }}
            />
          ) : null}
        </View>

        {readOnly ? (
          <CollapsibleSection
            summary={match.goalsFor != null && match.goalsAgainst != null ? `${match.goalsFor} - ${match.goalsAgainst}` : "Pas encore saisi"}
            title="Résultat du match"
          >
            <MatchResultForm
              goalsAgainst={match.goalsAgainst ?? null}
              goalsFor={match.goalsFor ?? null}
              key={match.id}
              matchId={match.id}
              onSaved={(result) => setMatch((current) => (current ? { ...current, ...result } : current))}
              playerStats={match.playerStats ?? []}
              players={resultPlayers}
            />
          </CollapsibleSection>
        ) : cancelled ? null : (
          <MatchClockPanel matchId={match.id} />
        )}

        {/* Composition facultative, repliée comme le résultat ; rien à préparer pour un match annulé. */}
        {cancelled ? null : (
          <CollapsibleSection
            style={{ marginTop: spacing.md }}
            summary={match.lineup.length > 0 ? `${match.lineup.length} titulaires · ${match.substitutePlayerIds.length} remplaçants` : "Facultative"}
            title="Composition"
          >
            {!locked && formations.length > 1 && (
              <View style={styles.formationRow}>
                <SelectField
                  label="Formation"
                  style={selectInRow}
                  onChange={(formationId) => void changeFormation(formationId)}
                  options={formations.map((formation) => ({ value: formation.id, label: formation.label }))}
                  value={match.formationId}
                />
              </View>
            )}

            <View style={styles.pitchWrap}>
              <MatchPitch
                captainPlayerId={match.captainPlayerId}
                lineup={match.lineup}
                onLineupMove={locked ? undefined : (lineup) => persist({ ...match, lineup })}
                numberOf={(playerId) => roster.find((player) => player.id === playerId)?.jerseyNumber || null}
                onSlotTap={
                  locked
                    ? undefined
                    : (slotId) => {
                        setPickerSlotId(slotId);
                      }
                }
                slots={slots}
              />
            </View>

            <View style={styles.bench}>
              <Text style={styles.benchTitle}>Remplaçants{locked ? "" : ` (max. ${maxSubstitutes(match.gameFormat as GameFormat)})`}</Text>
              <View style={styles.benchRow}>
                {Array.from({ length: maxSubstitutes(match.gameFormat as GameFormat) }, (_, index) => {
                  const playerId = match.substitutePlayerIds[index];
                  const player = playerId ? roster.find((candidate) => candidate.id === playerId) : null;
                  return (
                    <TouchableOpacity
                      accessibilityLabel={player ? `Remplaçant : ${player.name}` : "Remplaçant : aucun joueur, toucher pour affecter"}
                      accessibilityRole="button"
                      disabled={locked}
                      key={index}
                      onPress={() =>
                        player
                          ? Alert.alert(`Retirer ${player.name} du banc ?`, undefined, [
                              { text: "Annuler", style: "cancel" },
                              { text: "Retirer", style: "destructive", onPress: () => removeFromBench(player.id) },
                            ])
                          : setBenchPicking(true)
                      }
                      style={styles.benchItem}
                    >
                      <View style={[pitchStyles.token, player && pitchStyles.tokenFilled]}>
                        <Text style={[pitchStyles.tokenText, player && pitchStyles.tokenTextFilled]}>{player ? initials(player.name) : "+"}</Text>
                      </View>
                      <Text numberOfLines={1} style={[styles.benchName, !player && styles.benchNameFree]}>
                        {player ? player.name.split(" ")[0] : "Libre"}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* La composition se fait directement sur le terrain : pas de liste des postes en dessous. */}
            {!locked && <Text style={styles.sectionHint}>Touche un poste sur le terrain pour y placer un joueur, le changer ou le retirer.</Text>}
          </CollapsibleSection>
        )}

        <SnackbarMessage kind="error" onShown={setSaveError} text={saveError} />

        {cancelled ? null : (
          <MatchAnalysis formationId={match.formationId} gameFormat={gameFormat} matchId={match.id} opponentFormationId={match.opponentFormationId ?? null} />
        )}

        {!locked && (
          <View style={styles.resultInfo}>
            <Text style={styles.resultInfoTitle}>Score, buteurs et passeurs</Text>
            <Text style={styles.resultInfoText}>
              {canFinalize
                ? "Marque le match comme joué : le formulaire du score s’affiche aussitôt en haut de la fiche."
                : `Le score se saisit une fois le match marqué comme joué. Il manque : ${missing.join(" ").replace(/\.\s*/g, ". ").trim()}`}
            </Text>
          </View>
        )}

        {cancelled && !readOnly ? null : !readOnly ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: !canFinalize || finalizing }}
            disabled={!canFinalize || finalizing}
            onPress={finalize}
            style={[styles.finalizeButton, (!canFinalize || finalizing) && styles.finalizeButtonDisabled]}
          >
            <Text style={styles.finalizeButtonText}>{finalizing ? "…" : "Marquer comme joué →"}</Text>
          </TouchableOpacity>
        ) : (
          <>
            <TouchableOpacity accessibilityRole="button" onPress={() => router.push(`/observation?type=match&matchId=${id}`)} style={styles.finalizeButton}>
              <Text style={styles.finalizeButtonText}>Ajouter une observation →</Text>
            </TouchableOpacity>
            <TouchableOpacity
              accessibilityRole="button"
              disabled={finalizing}
              onPress={() =>
                Alert.alert("Rouvrir ce match ?", "Il redevient à préparer : composition, convocation et lieu modifiables. Le score saisi est gardé.", [
                  { text: "Annuler", style: "cancel" },
                  { text: "Rouvrir", onPress: () => void reopen() },
                ])
              }
              style={styles.reopenButton}
            >
              <Text style={styles.reopenButtonText}>{finalizing ? "…" : "Rouvrir ce match"}</Text>
            </TouchableOpacity>
          </>
        )}

        <View style={styles.dangerZone}>
          <Text style={styles.locationLabel}>Annuler ou supprimer</Text>
          {!readOnly ? (
            <CancelEventPanel
              cancellationNote={match.cancellationNote}
              cancelledAt={match.cancelledAt}
              hideState
              noun="le match"
              onChange={(state) => setMatch((current) => (current ? { ...current, ...state } : current))}
              url={`/api/matches/${encodeURIComponent(match.id)}/cancel`}
            />
          ) : null}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ disabled: removing }}
            disabled={removing}
            onPress={() =>
              Alert.alert(
                "Supprimer ce match ?",
                `Composition, présences et score seront perdus.${match.fromFeed ? " Il ne reviendra pas à la prochaine synchronisation du calendrier." : ""}`,
                [
                  { text: "Garder", style: "cancel" },
                  { text: "Supprimer", style: "destructive", onPress: () => void removeMatch() },
                ],
              )
            }
            style={styles.removeButton}
          >
            <Text style={styles.removeButtonText}>{removing ? "Suppression…" : "Supprimer le match"}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      <PlayerPicker
        captainPlayerId={match.captainPlayerId}
        onToggleCaptain={readOnly ? undefined : (playerId) => setCaptain(match.captainPlayerId === playerId ? null : playerId)}
        currentPlayerId={match.lineup.find((assignment) => assignment.slotId === pickerSlotId)?.playerId ?? null}
        onClear={() => {
          if (pickerSlotId) assignSlot(pickerSlotId, null);
          setPickerSlotId(null);
        }}
        onClose={() => setPickerSlotId(null)}
        onPick={(playerId) => {
          if (pickerSlotId) assignSlot(pickerSlotId, playerId);
          setPickerSlotId(null);
        }}
        // Joueurs concernés, plus ceux déjà placés s'ils ont été décochés depuis.
        players={roster.filter(
          (player) =>
            concernedPlayers([player], match.selectedPlayerIds ?? null).length > 0 || match.lineup.some((assignment) => assignment.playerId === player.id),
        )}
        statusOf={(playerId) => {
          const elsewhere = match.lineup.find((assignment) => assignment.playerId === playerId && assignment.slotId !== pickerSlotId);
          if (elsewhere) return "déjà titulaire";
          return match.substitutePlayerIds.includes(playerId) ? "remplaçant" : null;
        }}
        title={`Choisir un joueur${slots.find((slot) => slot.id === pickerSlotId) ? ` · ${slots.find((slot) => slot.id === pickerSlotId)!.roleLabel}` : ""}`}
        visible={pickerSlotId !== null}
      />
      <PlayerPicker
        onClose={() => setBenchPicking(false)}
        onPick={(playerId) => {
          addToBench(playerId);
          setBenchPicking(false);
        }}
        players={roster.filter(
          (player) => concernedPlayers([player], match.selectedPlayerIds ?? null).length > 0 && !match.substitutePlayerIds.includes(player.id),
        )}
        statusOf={(playerId) => (match.lineup.some((assignment) => assignment.playerId === playerId) ? "déjà titulaire" : null)}
        title="Choisir un remplaçant"
        visible={benchPicking}
      />
    </SafeAreaView>
  );
}

const styles = themedStyles(() =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.paper },
    page: { padding: spacing.lg, paddingBottom: 50 },
    step: { fontSize: 12, fontWeight: "800", color: colors.primary, letterSpacing: 1.1 },
    titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
    title: { maxWidth: PHOTO_TITLE_WIDTH, fontSize: 26, color: colors.ink, fontFamily: fonts.display, textTransform: "uppercase" },
    feedBadge: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: radii.pill, borderWidth: 1, borderColor: colors.primary },
    feedBadgeText: { fontSize: 12, fontWeight: "800", color: colors.primary, textTransform: "uppercase" },
    headLine: { maxWidth: PHOTO_TITLE_WIDTH, color: colors.ink },
    body: { fontSize: 12.5, color: colors.muted, marginTop: 6 },
    locationLabel: { fontSize: 12, fontWeight: "800", color: colors.muted },
    concerned: { marginTop: spacing.md, gap: spacing.sm },
    bench: { marginTop: spacing.md, padding: spacing.md, borderRadius: 20, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface },
    benchTitle: { color: colors.ink, fontSize: 15, fontWeight: "800", marginBottom: spacing.sm },
    benchRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    benchItem: { width: 64, alignItems: "center", gap: 4 },
    benchName: { maxWidth: 64, color: colors.ink, fontSize: 12, fontWeight: "800" },
    benchNameFree: { color: colors.muted, fontWeight: "700" },
    infoCard: {
      marginTop: spacing.md,
      padding: spacing.md,
      gap: 6,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    infoTitle: { color: colors.ink, fontSize: 15, fontWeight: "800" },
    dangerZone: { marginTop: spacing.lg, paddingTop: spacing.md, gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line },
    removeButton: {
      minHeight: 46,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.danger,
    },
    removeButtonText: { color: colors.danger, fontSize: 12, fontWeight: "800" },
    locationSave: {
      alignSelf: "flex-start",
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: spacing.md,
      paddingVertical: 8,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    locationSaveText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    formationRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 16 },
    pitchWrap: { marginTop: 16 },

    sectionHint: { fontSize: 12, color: colors.muted, marginBottom: 8 },
    fieldError: { color: colors.danger, fontSize: 12, marginTop: 14 },
    resultInfo: {
      marginTop: spacing.md,
      padding: spacing.md,
      gap: 4,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    resultInfoTitle: { color: colors.ink, fontSize: 14, fontWeight: "800" },
    resultInfoText: { color: colors.muted, fontSize: 12.5, lineHeight: 18 },
    finalizeButton: { minHeight: 48, marginTop: 20, alignItems: "center", justifyContent: "center", backgroundColor: colors.primary, borderRadius: radii.sm },
    finalizeButtonDisabled: { opacity: 0.45 },
    finalizeButtonText: { color: colors.primaryInk, fontSize: 12, fontWeight: "800" },
    cancelledNote: {
      marginTop: spacing.md,
      padding: 12,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.danger,
      backgroundColor: colors.dangerSoft,
      color: colors.danger,
      fontSize: 13,
      fontWeight: "700",
    },
    readonlyValue: { color: colors.ink, fontSize: 14 },
    reopenButton: {
      minHeight: 46,
      marginTop: 12,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.primary,
    },
    reopenButtonText: { color: colors.primary, fontSize: 12, fontWeight: "800" },
    modalClose: {
      minHeight: 44,
      marginTop: 10,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: radii.sm,
    },
  }),
);
