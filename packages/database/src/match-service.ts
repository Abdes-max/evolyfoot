import {
  defaultFormationId,
  fixtureFromTitle,
  formationSlots,
  gameFormats,
  listFormations,
  maxSubstitutes,
  normalizeTimeOfDay,
  transferLineup,
  validateMatchPlan,
  validateMatchResult,
} from "@evolyfoot/domain";
import type { AttendanceEntry, CalendarEvent, GameFormat, MatchLineupAssignment, MatchPlan, MatchResult, MatchVenue } from "@evolyfoot/domain";
import { EducatorNotFoundError, MatchNotFoundError, ValidationError } from "./errors";
import { readPlayerSelection } from "./player-selection";
import { correctAttendance } from "./attendance-correction";
import { matchKickoffTime } from "./match-time";
import type { EducatorRepository, MatchRepository, PersistedMatch, PlayerRepository } from "./repositories";

// Même format que frenchDateLabel (apps/web/src/app/date-format.ts), dupliqué ici plutôt que
// partagé entre client et serveur -- même convention que ce fichier-là, pour un match synchronisé
// côté serveur depuis un flux de calendrier abonné (voir syncFeed).
function frenchDateLabel(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(date).replace(/^\p{L}/u, (letter) => letter.toUpperCase());
}

function normalizeOpponent(opponent: string): string {
  const trimmed = opponent.trim();
  if (!trimmed) {
    throw new ValidationError("Indique l’équipe adverse.");
  }
  if (trimmed.length > 120) {
    throw new ValidationError("Le nom de l’équipe adverse est trop long (120 caractères maximum).");
  }
  return trimmed;
}

// Champ libre facultatif (rendez-vous, lieu, description) : une chaîne vide, absente ou déjà
// nulle devient `null` (le champ n'est pas renseigné), jamais une chaîne vide stockée telle quelle.
function normalizeOptionalText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

// Rendez-vous exprimé en minutes avant le coup d'envoi (voir matchMeetingTime côté base) -- un
// entier positif ou nul, sinon `null` (non renseigné).
function normalizeMeetingOffset(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

// Heure de fin ("17:30", heure du club, voir event-time.ts côté domaine) : facultative côté serveur
// (une version d'appli antérieure ne l'envoie pas), exigée par les formulaires de création. Doit
// suivre le coup d'envoi quand le match en a un.
function normalizeEndTime(endTime: string | null | undefined, date: Date | null): string | null {
  if (endTime === null || endTime === undefined || !endTime.trim()) {
    return null;
  }
  const normalized = normalizeTimeOfDay(endTime);
  if (normalized === null) {
    throw new ValidationError("Heure de fin invalide.");
  }
  const kickoff = matchKickoffTime(date);
  if (kickoff !== null && normalized <= kickoff) {
    throw new ValidationError("L’heure de fin doit suivre le coup d’envoi.");
  }
  return normalized;
}

function normalizeDateLabel(dateLabel: string): string {
  const trimmed = dateLabel.trim();
  if (!trimmed) {
    throw new ValidationError("Indique une date.");
  }
  return trimmed;
}

function normalizeGameFormat(gameFormat: number): GameFormat {
  if (!gameFormats.includes(gameFormat as GameFormat)) {
    throw new ValidationError("Choisis un format de jeu, du foot à 4 au foot à 11.");
  }
  return gameFormat as GameFormat;
}

function normalizeFormationId(gameFormat: GameFormat, formationId: string | undefined): string {
  if (formationId === undefined) {
    return defaultFormationId(gameFormat);
  }
  if (!listFormations(gameFormat).some((formation) => formation.id === formationId)) {
    throw new ValidationError("Cette formation ne correspond pas au format de jeu.");
  }
  return formationId;
}

// Reconstruit un MatchPlan (voir @evolyfoot/domain) à partir d'un match persisté, pour rejouer la
// validation du domaine côté serveur avant chaque écriture -- jamais faire confiance à une
// composition déjà validée telle quelle côté client.
function toMatchPlan(
  match: PersistedMatch,
  overrides: Partial<Pick<MatchPlan, "lineup" | "captainPlayerId" | "formationId" | "substitutePlayerIds">> = {},
): MatchPlan {
  return {
    opponent: match.opponent,
    dateLabel: match.dateLabel,
    venue: match.venue,
    gameFormat: match.gameFormat,
    formationId: overrides.formationId ?? match.formationId,
    status: match.status,
    lineup: overrides.lineup ?? match.lineup,
    captainPlayerId: overrides.captainPlayerId !== undefined ? overrides.captainPlayerId : match.captainPlayerId,
    substitutePlayerIds: overrides.substitutePlayerIds ?? match.substitutePlayerIds,
  };
}

function validateSubstitutesAgainstLineup(lineup: readonly MatchLineupAssignment[], substitutePlayerIds: readonly string[]): void {
  const starterIds = new Set(lineup.map((assignment) => assignment.playerId));
  const seen = new Set<string>();
  for (const playerId of substitutePlayerIds) {
    if (starterIds.has(playerId)) {
      throw new ValidationError("Un joueur ne peut être à la fois titulaire et remplaçant.");
    }
    if (seen.has(playerId)) {
      throw new ValidationError("Un même joueur ne peut être remplaçant qu’une fois.");
    }
    seen.add(playerId);
  }
}

function validateLineupAgainstFormation(gameFormat: GameFormat, formationId: string, lineup: readonly MatchLineupAssignment[]): void {
  const validSlotIds = new Set(formationSlots(gameFormat, formationId).map((slot) => slot.id));
  const seenSlots = new Set<string>();
  const seenPlayers = new Set<string>();
  for (const assignment of lineup) {
    if (!validSlotIds.has(assignment.slotId)) {
      throw new ValidationError("Poste inconnu dans la composition.");
    }
    if (seenSlots.has(assignment.slotId)) {
      throw new ValidationError("Un même poste ne peut être occupé qu’une fois.");
    }
    if (seenPlayers.has(assignment.playerId)) {
      throw new ValidationError("Un même joueur ne peut occuper qu’un seul poste.");
    }
    seenSlots.add(assignment.slotId);
    seenPlayers.add(assignment.playerId);
  }
}

// Heure de fin d'un match issu d'un flux abonné : celle de l'événement (DTEND), si elle suit le
// coup d'envoi le même jour -- sinon aucune, plutôt qu'une heure incohérente.
function feedEndTime(event: CalendarEvent): string | null {
  if (!event.date || !event.endDate || event.endDate.getTime() <= event.date.getTime()) {
    return null;
  }
  if (event.endDate.getTime() - event.date.getTime() >= 24 * 60 * 60 * 1000) {
    return null;
  }
  const endTime = matchKickoffTime(event.endDate);
  const kickoff = matchKickoffTime(event.date);
  return endTime && kickoff && endTime > kickoff ? endTime : null;
}

export class MatchService {
  constructor(
    private readonly educatorRepository: EducatorRepository,
    private readonly matchRepository: MatchRepository,
    // Effectif, pour vérifier les joueurs concernés (voir readPlayerSelection).
    private readonly playerRepository?: Pick<PlayerRepository, "listByEducator">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async list(educatorId: string): Promise<PersistedMatch[]> {
    return this.matchRepository.listByEducator(educatorId);
  }

  async get(educatorId: string, matchId: string): Promise<PersistedMatch> {
    const match = await this.matchRepository.findById(matchId, educatorId);
    if (!match) {
      throw new MatchNotFoundError();
    }
    return match;
  }

  async create(
    educatorId: string,
    input: {
      opponent: string;
      dateLabel: string;
      // Vraie date calendaire (voir le commentaire dans schema.prisma), dérivée côté client du
      // datepicker de création -- optionnelle pour ne pas casser un appelant qui n'a que
      // `dateLabel` (voir la même tolérance côté TrainingSessionRepository.create).
      date?: Date | null;
      venue: MatchVenue;
      gameFormat: number;
      formationId?: string;
      meetingOffsetMinutes?: number | null;
      meetingTime?: string;
      endTime?: string | null;
      location?: string;
      description?: string;
      selectedPlayerIds?: unknown;
    },
  ): Promise<PersistedMatch> {
    const opponent = normalizeOpponent(input.opponent);
    const endTime = normalizeEndTime(input.endTime, input.date ?? null);
    const dateLabel = normalizeDateLabel(input.dateLabel);
    const gameFormat = normalizeGameFormat(input.gameFormat);
    const formationId = normalizeFormationId(gameFormat, input.formationId);
    if (!(await this.educatorRepository.existsById(educatorId))) {
      throw new EducatorNotFoundError();
    }
    const selectedPlayerIds = await readPlayerSelection(this.playerRepository, educatorId, input.selectedPlayerIds);
    return this.matchRepository.create(educatorId, {
      opponent,
      dateLabel,
      date: input.date ?? null,
      meetingOffsetMinutes: normalizeMeetingOffset(input.meetingOffsetMinutes),
      venue: input.venue,
      gameFormat,
      formationId,
      meetingTime: normalizeOptionalText(input.meetingTime),
      endTime,
      location: normalizeOptionalText(input.location),
      description: normalizeOptionalText(input.description),
      ...(selectedPlayerIds !== undefined ? { selectedPlayerIds } : {}),
    });
  }

  // Resynchronise les matchs d'un calendrier abonné de l'équipe (voir CalendarFeed) :
  // un match par événement portant un UID, identifié par cet UID d'une synchro à l'autre (voir
  // MatchRepository.upsertFeedMatch) -- ne touche jamais un match déjà préparé au-delà de ses
  // champs d'identité/horaire. Un événement qui échoue à s'enregistrer n'empêche pas les suivants.
  // Matchs importés depuis un fichier .ics avant la lecture des titres « J3 - Club A - Club B » : l'adversaire contient
  // encore les deux équipes et le match est noté à domicile. Corrigés une fois, à l'ouverture de la liste, tant qu'ils
  // ne sont pas joués. Sans effet si le titre est ambigu (fixtureFromTitle le rend alors tel quel).
  async repairImportedTitles(educatorId: string, teamName: string): Promise<number> {
    const matches = await this.matchRepository.listByEducator(educatorId);
    let repaired = 0;
    for (const match of matches) {
      if (match.status !== "scheduled" || match.cancelledAt) {
        continue;
      }
      const fixture = fixtureFromTitle(match.opponent, teamName);
      if (fixture.opponent === match.opponent) {
        continue;
      }
      try {
        await this.matchRepository.update(match.id, educatorId, { opponent: fixture.opponent, venue: fixture.venue });
        repaired += 1;
      } catch {
        // Best-effort : la liste s'affiche même si une correction échoue.
      }
    }
    return repaired;
  }

  async syncFeed(
    educatorId: string,
    feedId: string,
    teamName: string,
    gameFormat: GameFormat,
    formationId: string,
    events: readonly CalendarEvent[],
  ): Promise<void> {
    for (const event of events) {
      if (!event.uid) {
        continue;
      }
      const fixture = fixtureFromTitle(event.title, teamName);
      try {
        await this.matchRepository.upsertFeedMatch(educatorId, event.uid, {
          feedId,
          opponent: fixture.opponent,
          dateLabel: event.date ? frenchDateLabel(event.date) : "Date à préciser",
          date: event.date,
          venue: fixture.venue,
          gameFormat,
          formationId,
          location: event.location,
          endTime: feedEndTime(event),
        });
      } catch {
        // Best-effort : un événement en échec ne doit pas bloquer la resynchronisation des autres.
      }
    }
  }

  // Rendez-vous (calculé à `date - meetingOffsetMinutes`, voir matchMeetingTime), lieu précis et
  // description -- modifiables indépendamment de la composition, avant comme après que le match
  // soit joué (une adresse ou une note reste correcte a posteriori, contrairement à la
  // composition qui décrit une prévision).
  async updateDetails(
    educatorId: string,
    matchId: string,
    input: {
      date?: Date | null;
      meetingOffsetMinutes?: number | null;
      meetingTime?: string | null;
      endTime?: string | null;
      location?: string | null;
      description?: string | null;
      opponentFormationId?: string | null;
      selectedPlayerIds?: unknown;
      // Visible des joueurs avant la convocation (sans réponse possible).
      visibleBeforeConvocation?: boolean;
      // Envoi planifié de la convocation ; `null` annule la planification.
      convocationScheduledAt?: Date | null;
    },
  ): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    if (match.fromFeed) {
      const dateChanged = input.date !== undefined && (input.date?.getTime() ?? null) !== (match.date?.getTime() ?? null);
      const locationChanged = input.location !== undefined && normalizeOptionalText(input.location) !== match.location;
      const endTimeChanged = input.endTime !== undefined && normalizeEndTime(input.endTime, match.date) !== match.endTime;
      if (dateChanged || locationChanged || endTimeChanged) {
        throw new ValidationError("Cet événement provient du calendrier abonné : les horaires et le lieu ne sont pas modifiables.");
      }
    }
    // Contrôlée contre le coup d'envoi après modification (nouvelle date ou date actuelle).
    const nextDate = input.date !== undefined ? input.date : match.date;
    const endTime = input.endTime !== undefined ? normalizeEndTime(input.endTime, nextDate) : undefined;
    if (input.endTime === undefined && input.date !== undefined && match.endTime !== null) {
      normalizeEndTime(match.endTime, nextDate);
    }
    if (input.opponentFormationId && !listFormations(match.gameFormat).some((formation) => formation.id === input.opponentFormationId)) {
      throw new ValidationError("Ce système n’existe pas pour ce format de jeu.");
    }
    if (input.convocationScheduledAt) {
      if (Number.isNaN(input.convocationScheduledAt.getTime()) || input.convocationScheduledAt.getTime() <= this.now().getTime()) {
        throw new ValidationError("Choisis une date d’envoi à venir.");
      }
      if (nextDate && input.convocationScheduledAt.getTime() >= nextDate.getTime()) {
        throw new ValidationError("La convocation doit partir avant le match.");
      }
    }
    const selectedPlayerIds = await readPlayerSelection(this.playerRepository, educatorId, input.selectedPlayerIds);
    return this.matchRepository.update(matchId, educatorId, {
      ...(selectedPlayerIds !== undefined ? { selectedPlayerIds } : {}),
      ...(typeof input.visibleBeforeConvocation === "boolean" ? { visibleBeforeConvocation: input.visibleBeforeConvocation } : {}),
      ...(input.convocationScheduledAt !== undefined ? { convocationScheduledAt: input.convocationScheduledAt } : {}),
      ...(input.opponentFormationId !== undefined ? { opponentFormationId: input.opponentFormationId } : {}),
      ...(input.date !== undefined ? { date: input.date } : {}),
      ...(input.meetingOffsetMinutes !== undefined ? { meetingOffsetMinutes: normalizeMeetingOffset(input.meetingOffsetMinutes) } : {}),
      ...(input.meetingTime !== undefined ? { meetingTime: normalizeOptionalText(input.meetingTime) } : {}),
      ...(endTime !== undefined ? { endTime } : {}),
      ...(input.location !== undefined ? { location: normalizeOptionalText(input.location) } : {}),
      ...(input.description !== undefined ? { description: normalizeOptionalText(input.description) } : {}),
    });
  }

  // Composition et capitaine modifiables librement tant que le match n'est pas marqué joué --
  // ne rejoue que la cohérence structurelle (postes valides, pas de doublon), pas l'exigence
  // "composition complète" de `markPlayed` ci-dessous : une préparation en
  // cours a le droit d'être incomplète.
  async updateLineup(
    educatorId: string,
    matchId: string,
    input: {
      lineup: readonly MatchLineupAssignment[];
      captainPlayerId: string | null;
      substitutePlayerIds?: readonly string[];
    },
  ): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    if (match.status === "played") {
      throw new ValidationError("Ce match est joué : rouvre-le pour modifier la composition.");
    }
    validateLineupAgainstFormation(match.gameFormat, match.formationId, input.lineup);
    if (input.captainPlayerId && !input.lineup.some((assignment) => assignment.playerId === input.captainPlayerId)) {
      throw new ValidationError("Le capitaine doit faire partie des titulaires.");
    }
    const substitutePlayerIds = input.substitutePlayerIds ?? match.substitutePlayerIds;
    validateSubstitutesAgainstLineup(input.lineup, substitutePlayerIds);
    return this.matchRepository.update(matchId, educatorId, {
      lineup: input.lineup,
      captainPlayerId: input.captainPlayerId,
      substitutePlayerIds,
    });
  }

  // Change de formation, et/ou de format de jeu -- la composition est reportée sur les nouveaux
  // postes (voir transferLineup côté domaine). Un format de jeu différent peut aussi réduire le nombre de remplaçants
  // autorisés (voir maxSubstitutes) : le banc est alors tronqué plutôt que rejeté en bloc.
  async changeFormation(educatorId: string, matchId: string, input: { formationId: string; gameFormat?: number }): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    if (match.status === "played") {
      throw new ValidationError("Ce match est joué : rouvre-le pour modifier la formation.");
    }
    const gameFormat = input.gameFormat === undefined ? match.gameFormat : normalizeGameFormat(input.gameFormat);
    if (!listFormations(gameFormat).some((formation) => formation.id === input.formationId)) {
      throw new ValidationError("Cette formation ne correspond pas au format de jeu.");
    }
    // Les joueurs déjà placés suivent sur les nouveaux postes ; ceux qui n'ont plus de place (format
    // plus petit) passent sur le banc tant qu'il reste de la place.
    const { lineup, leftOver } = transferLineup(
      match.lineup,
      formationSlots(match.gameFormat, match.formationId),
      formationSlots(gameFormat, input.formationId),
    );
    const substitutePlayerIds = [...match.substitutePlayerIds, ...leftOver.map((assignment) => assignment.playerId)].slice(0, maxSubstitutes(gameFormat));
    const captainPlayerId = lineup.some((assignment) => assignment.playerId === match.captainPlayerId) ? match.captainPlayerId : null;
    return this.matchRepository.update(matchId, educatorId, {
      gameFormat,
      formationId: input.formationId,
      lineup,
      captainPlayerId,
      substitutePlayerIds,
    });
  }

  async markPlayed(educatorId: string, matchId: string, attendance?: readonly AttendanceEntry[]): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    const errors = validateMatchPlan(toMatchPlan(match));
    if (Object.keys(errors).length > 0) {
      throw new ValidationError(Object.values(errors)[0]!);
    }
    return this.matchRepository.update(matchId, educatorId, {
      status: "played",
      ...(attendance ? { attendance } : {}),
    });
  }

  // Rouvre un match marqué joué par erreur : il redevient à préparer, le score déjà saisi est gardé.
  async reopen(educatorId: string, matchId: string): Promise<PersistedMatch> {
    await this.get(educatorId, matchId);
    return this.matchRepository.update(matchId, educatorId, { status: "scheduled" });
  }

  async saveResult(educatorId: string, matchId: string, result: MatchResult): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    if (match.status !== "played") {
      throw new ValidationError("Le résultat se saisit une fois le match joué.");
    }
    const error = validateMatchResult(result);
    if (error) {
      throw new ValidationError(error);
    }
    const known = new Map<string, string | null>();
    for (const assignment of match.lineup) {
      known.set(assignment.playerId, assignment.playerName);
    }
    for (const entry of match.attendance ?? []) {
      known.set(entry.playerId, known.get(entry.playerId) ?? entry.playerName);
    }
    for (const playerId of match.substitutePlayerIds) {
      known.set(playerId, known.get(playerId) ?? null);
    }
    const playerStats = result.playerStats
      .filter((stat) => stat.goals > 0 || stat.assists > 0)
      .map((stat) => {
        if (!known.has(stat.playerId)) {
          throw new ValidationError("Un buteur ou un passeur ne fait pas partie de ce match.");
        }
        // Le nom vient du match, pas de la requête : une valeur libre n’a rien à faire dans les statistiques.
        return { ...stat, playerName: known.get(stat.playerId) ?? stat.playerName.trim().slice(0, 120) };
      });
    return this.matchRepository.update(matchId, educatorId, {
      goalsFor: result.goalsFor,
      goalsAgainst: result.goalsAgainst,
      playerStats,
    });
  }

  // Présences validées ou corrigées par l’éducateur une fois le match joué (présent, en retard, absent).
  async setAttendance(educatorId: string, matchId: string, updates: unknown): Promise<PersistedMatch> {
    const match = await this.get(educatorId, matchId);
    if (match.cancelledAt) {
      throw new ValidationError("Ce match est annulé : rétablis-le d’abord.");
    }
    if (match.status !== "played") {
      throw new ValidationError("Les présences se valident une fois le match joué.");
    }
    const attendance = await correctAttendance({
      playerRepository: this.playerRepository,
      educatorId,
      selectedPlayerIds: match.selectedPlayerIds,
      existing: match.attendance,
      updates,
    });
    return this.matchRepository.update(matchId, educatorId, { attendance });
  }

  async remove(educatorId: string, matchId: string): Promise<void> {
    return this.matchRepository.remove(matchId, educatorId);
  }
}
