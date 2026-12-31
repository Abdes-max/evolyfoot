import { Prisma } from "./generated/prisma/client";
import type { CompetitionLineup, MatchPlayerStat, PersonalExercise, PersonalExerciseInput, PlayerSelection, TrainingSlotSchedule } from "@evolyfoot/domain";
import { parseCompetitionLineup } from "@evolyfoot/domain";
import { calendarFeedDefaultName } from "./calendar-feed-service";
import type { PrismaClient } from "./generated/prisma/client";
import {
  DiagnosticNotFoundError,
  DuplicateEducatorEmailError,
  EducatorNotFoundError,
  MatchNotFoundError,
  PlateauNotFoundError,
  PlayerEvaluationNotFoundError,
  PlayerNotFoundError,
  TeamNotFoundError,
  TournamentNotFoundError,
  TrainingSessionNotFoundError,
} from "./errors";
import {
  toEducatorAuthRecord,
  toEducatorProfile,
  toEducatorRecord,
  toPersistedDiagnostic,
  toPersistedMatch,
  toPersistedMessage,
  toPersistedObservation,
  toPersistedPlayer,
  toPersistedPlayerEvaluation,
  toPersistedTeamProfile,
  toPersistedPlateau,
  toPersistedTournament,
  toPersistedTrainingSession,
  toPrismaAgeGroup,
  fromPrismaDevelopmentTheme,
  toPrismaDevelopmentTheme,
  toPrismaMatchStatus,
  toPrismaMatchVenue,
  toPrismaMessageAuthorRole,
  toPrismaObservationEventType,
  toPrismaTrainingDay,
  toPlayerInviteRecord,
  toEmailVerificationRecord,
  toSessionRecord,
} from "./mappers";
import { ContactMessageRecord, ContactMessageRepository } from "./contact-message-service";
import { normalizeEducatorEmail } from "./email";
import type {
  AdjustmentDecision,
  ClubRecord,
  CompetitionCreate,
  CompetitionUpdate,
  NotificationInput,
  NotificationKind,
  NotificationPreferenceRepository,
  NotificationRecord,
  NotificationRepository,
  PushDeviceRepository,
  PersistedSeasonProgram,
  SeasonProgramRepository,
  ClubRepository,
  SharedClubExercise,
  AccountRole,
  StaffInviteRecord,
  StaffMember,
  StaffRepository,
  AccountRepository,
  DiagnosticRepository,
  EducatorAuthRecord,
  EducatorProfile,
  EducatorProfilePatch,
  EducatorProfileRepository,
  EducatorRecord,
  EducatorRepository,
  EmailVerificationRecord,
  EmailVerificationRepository,
  PasswordResetRecord,
  PasswordResetRepository,
  TeamShareCodeRepository,
  VisionLinkRepository,
  MatchRepository,
  MessageRepository,
  ObservationRepository,
  PersistedDiagnostic,
  PersistedMatch,
  PersistedMessage,
  PersistedObservation,
  PersistedPlateau,
  PersistedPlayer,
  PersistedPlayerEvaluation,
  PersistedTeamProfile,
  PersistedTournament,
  PersistedTrainingSession,
  PersistedTrainingSessionBlock,
  PlateauRepository,
  PlayerDetailsPatch,
  PlayerEvaluationRepository,
  FollowerRecord,
  FollowRequestRecord,
  PlayerFollowerRepository,
  PersonalExerciseRepository,
  PlayerEvaluationSource,
  PlayerRepository,
  PlayerInviteRecord,
  PlayerInviteRepository,
  SessionRecord,
  SessionRepository,
  TeamRepository,
  TeamSpaceRepository,
  TournamentRepository,
  TrainingSessionRepository,
} from "./repositories";
import type {
  AgeGroup,
  AttendanceEntry,
  DevelopmentTheme,
  DiagnosticScores,
  GameFormat,
  MatchLineupAssignment,
  MatchStatus,
  MatchVenue,
  MessageAuthorRole as DomainMessageAuthorRole,
  NotificationPreferences,
  ObservationReport,
  PlayerEvaluationScores,
  VisionTests,
  TeamProfile,
} from "@evolyfoot/domain";

function translateEducatorWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2002":
        throw new DuplicateEducatorEmailError();
      case "P2025":
        throw new EducatorNotFoundError();
      default:
        throw error;
    }
  }

  throw error;
}

function translateTeamWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2003":
        throw new EducatorNotFoundError();
      case "P2025":
        throw new TeamNotFoundError();
      default:
        throw error;
    }
  }

  throw error;
}

function translateDiagnosticWriteError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    switch (error.code) {
      case "P2003":
        throw new EducatorNotFoundError();
      case "P2025":
        throw new DiagnosticNotFoundError();
      default:
        throw error;
    }
  }

  throw error;
}

export class PrismaEducatorRepository implements EducatorRepository, EducatorProfileRepository, PlayerFollowerRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: {
    email: string;
    displayName: string;
    passwordHash: string;
    role?: AccountRole;
    linkedPlayerId?: string;
    ownerEducatorId?: string;
  }): Promise<EducatorRecord> {
    try {
      const educator = await this.prisma.educator.create({
        data: {
          email: normalizeEducatorEmail(input.email),
          displayName: input.displayName,
          passwordHash: input.passwordHash,
          ...(input.role ? { role: input.role } : {}),
          // L'enfant affiché est aussi le premier enfant suivi.
          ...(input.linkedPlayerId ? { linkedPlayerId: input.linkedPlayerId, followedPlayers: { create: { playerId: input.linkedPlayerId } } } : {}),
          ...(input.ownerEducatorId ? { ownerEducatorId: input.ownerEducatorId } : {}),
        },
      });
      return toEducatorRecord(educator);
    } catch (error) {
      return translateEducatorWriteError(error);
    }
  }

  async existsById(id: string): Promise<boolean> {
    const educator = await this.prisma.educator.findUnique({
      where: { id },
      select: { id: true },
    });
    return educator !== null;
  }

  async findById(id: string): Promise<EducatorRecord | null> {
    const educator = await this.prisma.educator.findUnique({ where: { id } });
    return educator === null ? null : toEducatorRecord(educator);
  }

  async findByEmail(email: string): Promise<EducatorAuthRecord | null> {
    const educator = await this.prisma.educator.findUnique({
      where: { email: normalizeEducatorEmail(email) },
    });
    return educator === null ? null : toEducatorAuthRecord(educator);
  }

  async findFollowers(playerId: string): Promise<EducatorRecord[]> {
    const links = await this.prisma.playerFollowerLink.findMany({ where: { playerId }, include: { account: true }, orderBy: { createdAt: "asc" } });
    return links.map((link) => toEducatorRecord(link.account));
  }

  async followedPlayerIds(accountId: string): Promise<string[]> {
    const links = await this.prisma.playerFollowerLink.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { playerId: true } });
    return links.map((link) => link.playerId);
  }

  async follow(accountId: string, playerId: string): Promise<void> {
    await this.prisma.playerFollowerLink.upsert({ where: { accountId_playerId: { accountId, playerId } }, create: { accountId, playerId }, update: {} });
  }

  async setDisplayedPlayer(accountId: string, playerId: string | null): Promise<void> {
    await this.prisma.educator.update({ where: { id: accountId }, data: { linkedPlayerId: playerId } });
  }

  async unfollow(accountId: string, playerId: string): Promise<void> {
    await this.prisma.playerFollowerLink.deleteMany({ where: { accountId, playerId } });
  }

  async listFollowers(playerId: string): Promise<FollowerRecord[]> {
    const links = await this.prisma.playerFollowerLink.findMany({
      where: { playerId },
      include: { account: { select: { displayName: true, email: true } } },
      orderBy: { createdAt: "asc" },
    });
    return links.map((link) => ({ accountId: link.accountId, displayName: link.account.displayName, email: link.account.email, since: link.createdAt }));
  }

  async requestFollow(accountId: string, playerId: string): Promise<void> {
    await this.prisma.playerFollowRequest.upsert({ where: { accountId_playerId: { accountId, playerId } }, create: { accountId, playerId }, update: {} });
  }

  async listRequests(playerId: string): Promise<FollowRequestRecord[]> {
    return this.prisma.playerFollowRequest.findMany({
      where: { playerId },
      include: { account: { select: { displayName: true, email: true } } },
      orderBy: { createdAt: "asc" },
    });
  }

  async findRequest(id: string): Promise<FollowRequestRecord | null> {
    return this.prisma.playerFollowRequest.findUnique({ where: { id }, include: { account: { select: { displayName: true, email: true } } } });
  }

  async deleteRequest(id: string): Promise<void> {
    await this.prisma.playerFollowRequest.deleteMany({ where: { id } });
  }

  async pendingPlayerIds(accountId: string): Promise<string[]> {
    const requests = await this.prisma.playerFollowRequest.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { playerId: true } });
    return requests.map((request) => request.playerId);
  }

  async findProfileById(id: string): Promise<EducatorProfile | null> {
    const educator = await this.prisma.educator.findUnique({ where: { id } });
    return educator === null ? null : toEducatorProfile(educator);
  }

  async findAuthById(id: string): Promise<EducatorAuthRecord | null> {
    const educator = await this.prisma.educator.findUnique({ where: { id } });
    return educator === null ? null : toEducatorAuthRecord(educator);
  }

  async updateProfile(id: string, patch: EducatorProfilePatch): Promise<EducatorProfile> {
    const educator = await this.prisma.educator.update({ where: { id }, data: patch });
    // Les espaces de ses autres équipes portent son nom (messages, convocations, espace joueur).
    if (patch.displayName !== undefined) {
      await this.prisma.educator.updateMany({ where: { ownerEducatorId: id, role: "team" }, data: { displayName: patch.displayName } });
    }
    return toEducatorProfile(educator);
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.prisma.educator.update({ where: { id }, data: { passwordHash } });
  }

  async markEmailVerified(id: string): Promise<void> {
    await this.prisma.educator.update({ where: { id }, data: { emailVerifiedAt: new Date() } });
  }
}

export class PrismaEmailVerificationRepository implements EmailVerificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: { educatorId: string; tokenHash: string; expiresAt: Date }): Promise<EmailVerificationRecord> {
    const verification = await this.prisma.emailVerification.create({ data: input });
    return toEmailVerificationRecord(verification);
  }

  async findByTokenHash(tokenHash: string): Promise<EmailVerificationRecord | null> {
    const verification = await this.prisma.emailVerification.findUnique({ where: { tokenHash } });
    return verification === null ? null : toEmailVerificationRecord(verification);
  }

  async markConsumed(id: string): Promise<void> {
    await this.prisma.emailVerification.update({ where: { id }, data: { consumedAt: new Date() } });
  }
}

export class PrismaPasswordResetRepository implements PasswordResetRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async countCreatedSince(educatorId: string, since: Date): Promise<number> {
    return this.prisma.passwordReset.count({ where: { educatorId, createdAt: { gte: since } } });
  }

  async replaceForEducator(input: { educatorId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.passwordReset.updateMany({
        where: { educatorId: input.educatorId, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.passwordReset.create({ data: input }),
    ]);
  }

  async findByTokenHash(tokenHash: string): Promise<PasswordResetRecord | null> {
    const reset = await this.prisma.passwordReset.findUnique({ where: { tokenHash } });
    return reset === null ? null : { id: reset.id, educatorId: reset.educatorId, expiresAt: reset.expiresAt, consumedAt: reset.consumedAt };
  }

  async apply(id: string, educatorId: string, passwordHash: string): Promise<boolean> {
    return this.prisma.$transaction(async (transaction) => {
      const { count } = await transaction.passwordReset.updateMany({
        where: { id, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      if (count === 0) {
        return false;
      }
      await transaction.educator.update({ where: { id: educatorId }, data: { passwordHash } });
      await transaction.session.deleteMany({ where: { educatorId } });
      return true;
    });
  }
}

export class PrismaTeamShareCodeRepository implements TeamShareCodeRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async replaceForEducator(input: { educatorId: string; codeHash: string; expiresAt: Date }): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.teamShareCode.deleteMany({ where: { educatorId: input.educatorId } }),
      this.prisma.teamShareCode.create({ data: input }),
    ]);
  }

  async consume(codeHash: string, now: Date): Promise<string | null> {
    const code = await this.prisma.teamShareCode.findUnique({ where: { codeHash } });
    if (!code) {
      return null;
    }
    // Deux échanges simultanés : un seul efface la ligne, l'autre n'obtient rien.
    const { count } = await this.prisma.teamShareCode.deleteMany({ where: { id: code.id } });
    return count === 1 && code.expiresAt > now ? code.educatorId : null;
  }
}

export class PrismaVisionLinkRepository implements VisionLinkRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async save(educatorId: string, ratingsKey: string): Promise<void> {
    await this.prisma.visionLink.upsert({
      where: { educatorId },
      create: { educatorId, ratingsKey },
      update: { ratingsKey, createdAt: new Date() },
    });
  }

  async findKey(educatorId: string): Promise<string | null> {
    return (await this.prisma.visionLink.findUnique({ where: { educatorId } }))?.ratingsKey ?? null;
  }

  async remove(educatorId: string): Promise<void> {
    await this.prisma.visionLink.deleteMany({ where: { educatorId } });
  }
}

export class PrismaStaffRepository implements StaffRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listMembers(ownerId: string): Promise<StaffMember[]> {
    return this.prisma.educator.findMany({
      where: { ownerEducatorId: ownerId, role: "assistant" },
      select: { id: true, displayName: true, email: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    });
  }

  async createInvite(input: { educatorId: string; tokenHash: string; expiresAt: Date }): Promise<void> {
    await this.prisma.staffInvite.create({ data: input });
  }

  async findInviteByTokenHash(tokenHash: string): Promise<StaffInviteRecord | null> {
    return this.prisma.staffInvite.findUnique({
      where: { tokenHash },
      select: { id: true, educatorId: true, tokenHash: true, expiresAt: true, consumedAt: true },
    });
  }

  async consumeInvite(id: string): Promise<boolean> {
    const { count } = await this.prisma.staffInvite.updateMany({ where: { id, consumedAt: null }, data: { consumedAt: new Date() } });
    return count === 1;
  }

  async removeMember(ownerId: string, memberId: string): Promise<boolean> {
    const { count } = await this.prisma.educator.deleteMany({ where: { id: memberId, ownerEducatorId: ownerId, role: "assistant" } });
    return count === 1;
  }
}

// Données exportées pour un compte et pour chacune de ses équipes ajoutées.
const exportedRelations = {
  sharingClub: { select: { name: true } },
  team: true,
  diagnostic: true,
  players: { include: { evaluations: true } },
  linkedPlayer: { include: { evaluations: true } },
  followedPlayers: { include: { player: { include: { evaluations: true } } } },
  trainingSessions: true,
  observations: true,
  matches: true,
  tournaments: true,
  plateaux: true,
  personalExercises: true,
  seasonProgram: true,
  notifications: true,
  pushDevices: { select: { platform: true, createdAt: true } },
} as const;

export class PrismaAccountRepository implements AccountRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // Tout ce qui appartient au compte, sans ses secrets ni les jetons de session et d'invitation. Les
  // équipes ajoutées par l'éducateur (espaces d'équipe) suivent, avec leurs propres données.
  async exportData(id: string): Promise<Record<string, unknown> | null> {
    const account = await this.prisma.educator.findUnique({ where: { id }, omit: { passwordHash: true }, include: exportedRelations });
    if (!account) {
      return null;
    }
    const additionalTeams =
      account.role === "coach"
        ? await this.prisma.educator.findMany({
            where: { ownerEducatorId: id, role: "team" },
            orderBy: { createdAt: "asc" },
            select: { id: true, displayName: true, createdAt: true, ...exportedRelations },
          })
        : [];
    // Compte tuteur : tous les enfants suivis ; compte coach : son effectif.
    const ownPlayerIds = account.followedPlayers.length > 0 ? account.followedPlayers.map((link) => link.playerId) : account.players.map((player) => player.id);
    const playerIds = [...ownPlayerIds, ...additionalTeams.flatMap((team) => team.players.map((player) => player.id))];
    const messages = await this.prisma.messageRecord.findMany({ where: { playerId: { in: playerIds } }, orderBy: { createdAt: "asc" } });
    return { ...account, messages, additionalTeams };
  }

  async findPasswordHash(id: string): Promise<string | null> {
    const account = await this.prisma.educator.findUnique({ where: { id }, select: { passwordHash: true } });
    return account?.passwordHash ?? null;
  }

  async delete(id: string): Promise<void> {
    await this.prisma.educator.delete({ where: { id } });
  }
}

export class PrismaSessionRepository implements SessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: { educatorId: string; tokenHash: string; expiresAt: Date }): Promise<SessionRecord> {
    const session = await this.prisma.session.create({
      data: {
        educatorId: input.educatorId,
        tokenHash: input.tokenHash,
        expiresAt: input.expiresAt,
      },
    });
    return toSessionRecord(session);
  }

  async findValidByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const session = await this.prisma.session.findFirst({
      where: { tokenHash, expiresAt: { gt: new Date() } },
    });
    return session === null ? null : toSessionRecord(session);
  }

  async deleteByTokenHash(tokenHash: string): Promise<void> {
    await this.prisma.session.deleteMany({ where: { tokenHash } });
  }

  async deleteOthers(educatorId: string, keptTokenHash: string | null): Promise<void> {
    await this.prisma.session.deleteMany({
      where: { educatorId, ...(keptTokenHash ? { tokenHash: { not: keptTokenHash } } : {}) },
    });
  }

  async setActiveTeam(tokenHash: string, activeTeamId: string | null): Promise<void> {
    await this.prisma.session.updateMany({ where: { tokenHash }, data: { activeTeamId } });
  }
}

export class PrismaTeamSpaceRepository implements TeamSpaceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listForOwner(ownerId: string): Promise<EducatorRecord[]> {
    const spaces = await this.prisma.educator.findMany({ where: { ownerEducatorId: ownerId, role: "team" }, orderBy: { createdAt: "asc" } });
    return spaces.map(toEducatorRecord);
  }

  async remove(ownerId: string, teamSpaceId: string): Promise<boolean> {
    const { count } = await this.prisma.educator.deleteMany({ where: { id: teamSpaceId, ownerEducatorId: ownerId, role: "team" } });
    return count > 0;
  }
}

export class PrismaPlayerInviteRepository implements PlayerInviteRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: { educatorId: string; playerId: string; tokenHash: string; token: string; expiresAt: Date }): Promise<PlayerInviteRecord> {
    const invite = await this.prisma.playerInvite.create({ data: input });
    return toPlayerInviteRecord(invite);
  }

  async findByTokenHash(tokenHash: string): Promise<PlayerInviteRecord | null> {
    const invite = await this.prisma.playerInvite.findUnique({ where: { tokenHash } });
    return invite === null ? null : toPlayerInviteRecord(invite);
  }

  async findCurrentForPlayer(playerId: string, now: Date): Promise<PlayerInviteRecord | null> {
    const invite = await this.prisma.playerInvite.findFirst({
      where: { playerId, consumedAt: null, token: { not: null }, expiresAt: { gt: now } },
      orderBy: { createdAt: "desc" },
    });
    return invite === null ? null : toPlayerInviteRecord(invite);
  }

  async expireForPlayer(playerId: string, now: Date): Promise<void> {
    await this.prisma.playerInvite.updateMany({ where: { playerId, expiresAt: { gt: now } }, data: { expiresAt: now } });
  }

  async markConsumed(id: string): Promise<void> {
    await this.prisma.playerInvite.update({ where: { id }, data: { consumedAt: new Date() } });
  }
}

export class PrismaNotificationRepository implements NotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async coachRecipients(educatorId: string): Promise<string[]> {
    const educator = await this.prisma.educator.findUnique({ where: { id: educatorId }, select: { id: true, role: true, ownerEducatorId: true } });
    if (!educator) return [];
    // Un espace d'équipe ne se connecte pas : on prévient le coach qui le possède.
    const ownerId = educator.role === "team" && educator.ownerEducatorId ? educator.ownerEducatorId : educator.id;
    const assistants = await this.prisma.educator.findMany({ where: { ownerEducatorId: ownerId, role: "assistant" }, select: { id: true } });
    return [ownerId, ...assistants.map((assistant) => assistant.id)];
  }

  async playerAccountIds(playerId: string): Promise<string[]> {
    const links = await this.prisma.playerFollowerLink.findMany({ where: { playerId }, select: { accountId: true } });
    return links.map((link) => link.accountId);
  }

  async pendingFollowRequestPlayerIds(accountId: string): Promise<string[]> {
    const account = await this.prisma.educator.findUnique({ where: { id: accountId }, select: { id: true, role: true, ownerEducatorId: true } });
    if (!account || account.role === "player") return [];
    // Un adjoint voit l'équipe de son coach (ou de l'espace d'équipe qui l'a invité) ; un coach, ses espaces d'équipe en plus.
    const ownerId = account.role === "coach" || !account.ownerEducatorId ? account.id : account.ownerEducatorId;
    const spaces = await this.prisma.educator.findMany({ where: { ownerEducatorId: ownerId, role: "team" }, select: { id: true } });
    const requests = await this.prisma.playerFollowRequest.findMany({
      where: { player: { educatorId: { in: [ownerId, ...spaces.map((space) => space.id)] } } },
      select: { playerId: true },
    });
    return [...new Set(requests.map((request) => request.playerId))];
  }

  async createMany(inputs: NotificationInput[]): Promise<void> {
    await this.prisma.notification.createMany({ data: inputs.map((input) => ({ ...input, threadPlayerId: input.threadPlayerId ?? null })) });
  }

  async list(recipientId: string, limit: number): Promise<NotificationRecord[]> {
    const records = await this.prisma.notification.findMany({ where: { recipientId }, orderBy: { createdAt: "desc" }, take: limit });
    return records.map((record) => ({ ...record, kind: record.kind as NotificationKind }));
  }

  countUnread(recipientId: string, kind?: NotificationKind): Promise<number> {
    return this.prisma.notification.count({ where: { recipientId, readAt: null, ...(kind ? { kind } : {}) } });
  }

  async markRead(recipientId: string, filter: { ids?: string[]; threadPlayerId?: string; kind?: NotificationKind }): Promise<void> {
    await this.prisma.notification.updateMany({
      where: {
        recipientId,
        readAt: null,
        ...(filter.ids ? { id: { in: filter.ids } } : {}),
        ...(filter.threadPlayerId ? { threadPlayerId: filter.threadPlayerId } : {}),
        ...(filter.kind ? { kind: filter.kind } : {}),
      },
      data: { readAt: new Date() },
    });
  }
}

export class PrismaPushDeviceRepository implements PushDeviceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  // Un téléphone change de main (déconnexion puis autre compte) : le jeton suit le dernier compte.
  async register(educatorId: string, token: string, platform: string): Promise<void> {
    await this.prisma.pushDevice.upsert({ where: { token }, create: { educatorId, token, platform }, update: { educatorId, platform } });
  }

  async unregister(educatorId: string, token: string): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { educatorId, token } });
  }

  async tokensFor(educatorIds: string[]): Promise<Array<{ educatorId: string; token: string }>> {
    return this.prisma.pushDevice.findMany({ where: { educatorId: { in: educatorIds } }, select: { educatorId: true, token: true } });
  }

  async removeTokens(tokens: string[]): Promise<void> {
    await this.prisma.pushDevice.deleteMany({ where: { token: { in: tokens } } });
  }
}

export class PrismaNotificationPreferenceRepository implements NotificationPreferenceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async get(educatorId: string): Promise<unknown> {
    const educator = await this.prisma.educator.findUnique({ where: { id: educatorId }, select: { notificationPreferences: true } });
    return educator?.notificationPreferences ?? null;
  }

  async getMany(educatorIds: string[]): Promise<Map<string, unknown>> {
    const educators = await this.prisma.educator.findMany({ where: { id: { in: educatorIds } }, select: { id: true, notificationPreferences: true } });
    return new Map(educators.map((educator) => [educator.id, educator.notificationPreferences]));
  }

  async save(educatorId: string, preferences: NotificationPreferences): Promise<void> {
    await this.prisma.educator.update({ where: { id: educatorId }, data: { notificationPreferences: { ...preferences } } });
  }
}

export class PrismaMessageRepository implements MessageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByPlayer(educatorId: string, playerId: string): Promise<PersistedMessage[]> {
    const records = await this.prisma.messageRecord.findMany({
      where: { educatorId, playerId },
      orderBy: { createdAt: "asc" },
    });
    return records.map(toPersistedMessage);
  }

  async create(input: {
    educatorId: string;
    playerId: string;
    authorRole: DomainMessageAuthorRole;
    authorName: string;
    text: string;
  }): Promise<PersistedMessage> {
    const record = await this.prisma.messageRecord.create({
      data: {
        educatorId: input.educatorId,
        playerId: input.playerId,
        authorRole: toPrismaMessageAuthorRole(input.authorRole),
        authorName: input.authorName,
        text: input.text,
      },
    });
    return toPersistedMessage(record);
  }
}

export class PrismaDiagnosticRepository implements DiagnosticRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async upsertForEducator(educatorId: string, scores: DiagnosticScores): Promise<PersistedDiagnostic> {
    try {
      const diagnostic = await this.prisma.diagnostic.upsert({
        where: { educatorId },
        create: { educatorId, ...scores },
        update: { ...scores },
      });
      return toPersistedDiagnostic(diagnostic);
    } catch (error) {
      return translateDiagnosticWriteError(error);
    }
  }

  async findForEducator(educatorId: string): Promise<PersistedDiagnostic | null> {
    const diagnostic = await this.prisma.diagnostic.findUnique({ where: { educatorId } });
    return diagnostic === null ? null : toPersistedDiagnostic(diagnostic);
  }
}

function toPersistedSeasonProgram(program: {
  educatorId: string;
  priorities: Parameters<typeof fromPrismaDevelopmentTheme>[0][];
  startDate: Date;
  schedule: unknown;
}): PersistedSeasonProgram {
  return {
    educatorId: program.educatorId,
    priorities: program.priorities.map(fromPrismaDevelopmentTheme),
    startDate: program.startDate,
    schedule: Array.isArray(program.schedule) ? (program.schedule as TrainingSlotSchedule[]) : [],
  };
}

export class PrismaSeasonProgramRepository implements SeasonProgramRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async upsertForEducator(
    educatorId: string,
    priorities: DevelopmentTheme[],
    startDate: Date,
    schedule?: TrainingSlotSchedule[],
  ): Promise<PersistedSeasonProgram> {
    const data = {
      priorities: priorities.map(toPrismaDevelopmentTheme),
      startDate,
      ...(schedule ? { schedule: schedule as unknown as Prisma.InputJsonValue } : {}),
    };
    const program = await this.prisma.seasonProgram.upsert({ where: { educatorId }, create: { educatorId, ...data }, update: data });
    return toPersistedSeasonProgram(program);
  }

  async saveSchedule(educatorId: string, schedule: TrainingSlotSchedule[]): Promise<PersistedSeasonProgram | null> {
    const { count } = await this.prisma.seasonProgram.updateMany({ where: { educatorId }, data: { schedule: schedule as unknown as Prisma.InputJsonValue } });
    return count === 0 ? null : this.findForEducator(educatorId);
  }

  async findForEducator(educatorId: string): Promise<PersistedSeasonProgram | null> {
    const program = await this.prisma.seasonProgram.findUnique({ where: { educatorId } });
    return program === null ? null : toPersistedSeasonProgram(program);
  }
}

// Premier calendrier abonné de l'équipe, pour `TeamProfile.calendarFeedUrl` (voir toPersistedTeamProfile).
const teamFirstFeed = {
  educator: { select: { calendarFeeds: { select: { url: true }, orderBy: { createdAt: "asc" as const }, take: 1 } } },
};

export class PrismaTeamRepository implements TeamRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async upsertForEducator(educatorId: string, profile: TeamProfile): Promise<PersistedTeamProfile> {
    try {
      const team = await this.prisma.team.upsert({
        include: teamFirstFeed,
        where: { educatorId },
        create: {
          educatorId,
          name: profile.name,
          ageGroup: toPrismaAgeGroup(profile.ageGroup),
          gameFormat: profile.gameFormat,
          playerCount: profile.playerCount,
          sessionsPerWeek: profile.sessionsPerWeek,
          trainingDays: profile.trainingDays.map(toPrismaTrainingDay),
        },
        update: {
          name: profile.name,
          ageGroup: toPrismaAgeGroup(profile.ageGroup),
          gameFormat: profile.gameFormat,
          playerCount: profile.playerCount,
          sessionsPerWeek: profile.sessionsPerWeek,
          trainingDays: profile.trainingDays.map(toPrismaTrainingDay),
        },
      });
      return toPersistedTeamProfile(team);
    } catch (error) {
      return translateTeamWriteError(error);
    }
  }

  async findDefaultLineup(educatorId: string): Promise<CompetitionLineup | null> {
    const team = await this.prisma.team.findUnique({ where: { educatorId }, select: { defaultLineup: true } });
    return parseCompetitionLineup(team?.defaultLineup ?? null);
  }

  async updateDefaultLineup(educatorId: string, lineup: CompetitionLineup | null): Promise<void> {
    try {
      await this.prisma.team.update({
        where: { educatorId },
        data: { defaultLineup: lineup === null ? Prisma.DbNull : (lineup as unknown as Prisma.InputJsonValue) },
      });
    } catch (error) {
      translateTeamWriteError(error);
    }
  }

  async updateLogo(educatorId: string, logo: string | null): Promise<PersistedTeamProfile> {
    try {
      return toPersistedTeamProfile(await this.prisma.team.update({ where: { educatorId }, data: { logo }, include: teamFirstFeed }));
    } catch (error) {
      return translateTeamWriteError(error);
    }
  }

  async updateCalendarFeedUrl(educatorId: string, calendarFeedUrl: string | null): Promise<PersistedTeamProfile> {
    try {
      const team = await this.prisma.team.findUniqueOrThrow({ where: { educatorId }, select: { id: true } });
      if (calendarFeedUrl === null) {
        await this.prisma.$transaction([
          this.prisma.matchRecord.updateMany({ where: { educatorId, fromFeed: true }, data: { fromFeed: false } }),
          this.prisma.calendarFeed.deleteMany({ where: { educatorId } }),
        ]);
      } else {
        await this.prisma.calendarFeed.upsert({
          where: { educatorId_url: { educatorId, url: calendarFeedUrl } },
          create: { educatorId, url: calendarFeedUrl, name: calendarFeedDefaultName(calendarFeedUrl) },
          update: {},
        });
      }
      return toPersistedTeamProfile(await this.prisma.team.findUniqueOrThrow({ where: { id: team.id }, include: teamFirstFeed }));
    } catch (error) {
      return translateTeamWriteError(error);
    }
  }

  async findForEducator(educatorId: string): Promise<PersistedTeamProfile | null> {
    const team = await this.prisma.team.findUnique({ where: { educatorId }, include: teamFirstFeed });
    return team === null ? null : toPersistedTeamProfile(team);
  }
}

// `create` ne peut échouer côté contrainte que sur la clé étrangère (P2003) : ni conflit
// d'unicité (aucune colonne unique hors la clé primaire générée) ni "non trouvé" (pas
// d'update/delete) ne s'appliquent à un simple ajout à l'historique.
function translateHistoryCreateError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new EducatorNotFoundError();
  }

  throw error;
}

export class PrismaTrainingSessionRepository implements TrainingSessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(
    educatorId: string,
    input: {
      title: string;
      ageGroup: AgeGroup;
      playerCount: number;
      theme: DevelopmentTheme;
      intention: string;
      blocks: PersistedTrainingSessionBlock[];
      cycleNumber: number;
      weekNumber: number;
      slot: number;
      meetingAt: Date;
      location?: string | null;
      attendance?: readonly AttendanceEntry[];
      preparationSeconds?: number;
    },
  ): Promise<PersistedTrainingSession> {
    const blocks = input.blocks as unknown as Prisma.InputJsonValue;
    const location = input.location !== undefined ? { location: input.location } : {};
    const attendance = input.attendance ? (input.attendance as unknown as Prisma.InputJsonValue) : undefined;
    try {
      // Upsert sur le créneau : (re)générer la séance d'un créneau déjà occupé la remplace, y
      // compris son rendez-vous (obligatoire à chaque génération, voir TrainingSessionService.save).
      const record = await this.prisma.trainingSessionRecord.upsert({
        where: {
          training_session_slot: { educatorId, cycleNumber: input.cycleNumber, weekNumber: input.weekNumber, slot: input.slot },
        },
        create: {
          educatorId,
          title: input.title,
          ageGroup: toPrismaAgeGroup(input.ageGroup),
          playerCount: input.playerCount,
          theme: toPrismaDevelopmentTheme(input.theme),
          intention: input.intention,
          blocks,
          cycleNumber: input.cycleNumber,
          weekNumber: input.weekNumber,
          slot: input.slot,
          meetingAt: input.meetingAt,
          ...location,
          attendance,
          preparationSeconds: input.preparationSeconds,
        },
        update: {
          title: input.title,
          ageGroup: toPrismaAgeGroup(input.ageGroup),
          playerCount: input.playerCount,
          theme: toPrismaDevelopmentTheme(input.theme),
          intention: input.intention,
          blocks,
          meetingAt: input.meetingAt,
          ...location,
          ...(attendance !== undefined ? { attendance } : {}),
        },
      });
      return toPersistedTrainingSession(record);
    } catch (error) {
      return translateHistoryCreateError(error);
    }
  }

  async listByEducator(educatorId: string): Promise<PersistedTrainingSession[]> {
    const records = await this.prisma.trainingSessionRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return records.map(toPersistedTrainingSession);
  }

  async currentCycle(educatorId: string): Promise<number> {
    const educator = await this.prisma.educator.findUnique({ where: { id: educatorId }, select: { currentCycle: true } });
    return educator?.currentCycle ?? 1;
  }

  async advanceCycle(educatorId: string): Promise<number> {
    const educator = await this.prisma.educator.update({
      where: { id: educatorId },
      data: { currentCycle: { increment: 1 } },
      select: { currentCycle: true },
    });
    return educator.currentCycle;
  }

  async findById(id: string, educatorId: string): Promise<PersistedTrainingSession | null> {
    const record = await this.prisma.trainingSessionRecord.findFirst({ where: { id, educatorId } });
    return record ? toPersistedTrainingSession(record) : null;
  }

  async update(
    id: string,
    educatorId: string,
    input: {
      blocks?: PersistedTrainingSessionBlock[];
      meetingAt?: Date | null;
      location?: string | null;
      description?: string | null;
      attendance?: readonly AttendanceEntry[];
      convokedAt?: Date;
      cancelledAt?: Date | null;
      cancellationNote?: string | null;
    },
  ): Promise<PersistedTrainingSession> {
    const { count } = await this.prisma.trainingSessionRecord.updateMany({
      where: { id, educatorId },
      data: {
        ...(input.blocks !== undefined ? { blocks: input.blocks as unknown as Prisma.InputJsonValue } : {}),
        ...(input.meetingAt !== undefined ? { meetingAt: input.meetingAt } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.attendance !== undefined ? { attendance: input.attendance as unknown as Prisma.InputJsonValue } : {}),
        ...(input.convokedAt !== undefined ? { convokedAt: input.convokedAt } : {}),
        ...(input.cancelledAt !== undefined ? { cancelledAt: input.cancelledAt } : {}),
        ...(input.cancellationNote !== undefined ? { cancellationNote: input.cancellationNote } : {}),
      },
    });
    if (count === 0) {
      throw new TrainingSessionNotFoundError();
    }
    const record = await this.prisma.trainingSessionRecord.findUniqueOrThrow({ where: { id } });
    return toPersistedTrainingSession(record);
  }
}

export class PrismaObservationRepository implements ObservationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedObservation[]> {
    const records = await this.prisma.observationRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return records.map(toPersistedObservation);
  }

  async findById(id: string, educatorId: string): Promise<PersistedObservation | null> {
    const record = await this.prisma.observationRecord.findFirst({ where: { id, educatorId } });
    return record === null ? null : toPersistedObservation(record);
  }

  async setAdjustmentDecision(id: string, educatorId: string, decision: AdjustmentDecision | null): Promise<boolean> {
    const { count } = await this.prisma.observationRecord.updateMany({
      where: { id, educatorId },
      data: { adjustmentDecision: decision, adjustmentDecidedAt: decision ? new Date() : null },
    });
    return count > 0;
  }

  async create(educatorId: string, report: ObservationReport, matchId?: string, entrySeconds?: number): Promise<PersistedObservation> {
    try {
      const record = await this.prisma.observationRecord.create({
        data: {
          educatorId,
          eventType: toPrismaObservationEventType(report.eventType),
          title: report.title,
          dateLabel: report.dateLabel,
          players: report.players as unknown as Prisma.InputJsonValue,
          ratings: report.ratings as unknown as Prisma.InputJsonValue,
          signals: report.signals as unknown as Prisma.InputJsonValue,
          note: report.note ?? null,
          summary: report.summary as unknown as Prisma.InputJsonValue,
          matchId: matchId ?? null,
          entrySeconds: entrySeconds ?? null,
        },
      });
      return toPersistedObservation(record);
    } catch (error) {
      return translateHistoryCreateError(error);
    }
  }
}

function translatePlayerCreateError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new EducatorNotFoundError();
  }
  throw error;
}

export class PrismaPlayerRepository implements PlayerRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedPlayer[]> {
    const players = await this.prisma.player.findMany({ where: { educatorId }, orderBy: { createdAt: "asc" } });
    return players.map(toPersistedPlayer);
  }

  async findById(id: string, educatorId: string): Promise<PersistedPlayer | null> {
    const player = await this.prisma.player.findFirst({ where: { id, educatorId } });
    return player === null ? null : toPersistedPlayer(player);
  }

  async findAnyById(id: string): Promise<PersistedPlayer | null> {
    const player = await this.prisma.player.findUnique({ where: { id } });
    return player === null ? null : toPersistedPlayer(player);
  }

  async create(educatorId: string, firstName: string, lastName = ""): Promise<PersistedPlayer> {
    try {
      const player = await this.prisma.player.create({ data: { educatorId, firstName, lastName } });
      return toPersistedPlayer(player);
    } catch (error) {
      return translatePlayerCreateError(error);
    }
  }

  // `updateMany`/`deleteMany` (plutôt que `update`/`delete`, qui ne peuvent filtrer que sur une
  // clé unique) vérifient l'appartenance à `educatorId` dans la même requête que l'écriture --
  // jamais un `findUnique` puis un `update` séparés, qui laisserait une fenêtre entre la
  // vérification et l'écriture.
  async rename(id: string, educatorId: string, firstName: string, lastName = ""): Promise<PersistedPlayer> {
    return this.update(id, educatorId, { firstName, lastName });
  }

  async update(id: string, educatorId: string, patch: PlayerDetailsPatch): Promise<PersistedPlayer> {
    const { count } = await this.prisma.player.updateMany({ where: { id, educatorId }, data: patch });
    if (count === 0) {
      throw new PlayerNotFoundError();
    }
    const player = await this.prisma.player.findUniqueOrThrow({ where: { id } });
    return toPersistedPlayer(player);
  }

  async remove(id: string, educatorId: string): Promise<void> {
    const { count } = await this.prisma.player.deleteMany({ where: { id, educatorId } });
    if (count === 0) {
      throw new PlayerNotFoundError();
    }
  }
}

function translateMatchCreateError(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
    throw new EducatorNotFoundError();
  }
  throw error;
}

export class PrismaMatchRepository implements MatchRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedMatch[]> {
    const matches = await this.prisma.matchRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return matches.map(toPersistedMatch);
  }

  async findById(id: string, educatorId: string): Promise<PersistedMatch | null> {
    const match = await this.prisma.matchRecord.findFirst({ where: { id, educatorId } });
    return match === null ? null : toPersistedMatch(match);
  }

  async create(
    educatorId: string,
    input: {
      opponent: string;
      dateLabel: string;
      venue: MatchVenue;
      gameFormat: GameFormat;
      formationId: string;
      date?: Date | null;
      meetingOffsetMinutes?: number | null;
      meetingTime?: string | null;
      endTime?: string | null;
      location?: string | null;
      description?: string | null;
      selectedPlayerIds?: PlayerSelection;
    },
  ): Promise<PersistedMatch> {
    try {
      const match = await this.prisma.matchRecord.create({
        data: {
          educatorId,
          opponent: input.opponent,
          dateLabel: input.dateLabel,
          date: input.date ?? null,
          meetingOffsetMinutes: input.meetingOffsetMinutes ?? null,
          venue: toPrismaMatchVenue(input.venue),
          gameFormat: input.gameFormat,
          formationId: input.formationId,
          meetingTime: input.meetingTime,
          endTime: input.endTime ?? null,
          location: input.location,
          description: input.description,
          ...(input.selectedPlayerIds ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
        },
      });
      return toPersistedMatch(match);
    } catch (error) {
      return translateMatchCreateError(error);
    }
  }

  async upsertFeedMatch(
    educatorId: string,
    feedUid: string,
    input: {
      feedId: string;
      opponent: string;
      dateLabel: string;
      date: Date | null;
      venue: MatchVenue;
      gameFormat: GameFormat;
      formationId: string;
      location: string | null;
      endTime: string | null;
    },
  ): Promise<PersistedMatch | null> {
    const dismissed = await this.prisma.dismissedFeedEvent.findUnique({ where: { educatorId_feedUid: { educatorId, feedUid } } });
    if (dismissed) {
      return null;
    }
    const match = await this.prisma.matchRecord.upsert({
      where: { educatorId_feedUid: { educatorId, feedUid } },
      create: {
        educatorId,
        fromFeed: true,
        feedUid,
        feedId: input.feedId,
        opponent: input.opponent,
        dateLabel: input.dateLabel,
        date: input.date,
        venue: toPrismaMatchVenue(input.venue),
        gameFormat: input.gameFormat,
        formationId: input.formationId,
        location: input.location,
        endTime: input.endTime,
      },
      // Seuls les champs issus du flux sont retouchés -- jamais lineup/attendance/résultat/etc.
      // d'un match déjà préparé depuis la dernière synchro.
      update: {
        fromFeed: true,
        feedId: input.feedId,
        opponent: input.opponent,
        dateLabel: input.dateLabel,
        date: input.date,
        venue: toPrismaMatchVenue(input.venue),
        location: input.location,
        endTime: input.endTime,
      },
    });
    return toPersistedMatch(match);
  }

  // `updateMany` (plutôt que `update`, qui ne peut filtrer que sur une clé unique) vérifie
  // l'appartenance à `educatorId` dans la même requête que l'écriture -- même principe que
  // PrismaPlayerRepository.rename ci-dessus.
  async update(
    id: string,
    educatorId: string,
    input: {
      opponent?: string;
      dateLabel?: string;
      date?: Date | null;
      venue?: MatchVenue;
      gameFormat?: GameFormat;
      formationId?: string;
      status?: MatchStatus;
      lineup?: readonly MatchLineupAssignment[];
      captainPlayerId?: string | null;
      substitutePlayerIds?: readonly string[];
      attendance?: readonly AttendanceEntry[];
      opponentFormationId?: string | null;
      goalsFor?: number;
      goalsAgainst?: number;
      playerStats?: readonly MatchPlayerStat[];
      meetingOffsetMinutes?: number | null;
      meetingTime?: string | null;
      endTime?: string | null;
      location?: string | null;
      description?: string | null;
      selectedPlayerIds?: PlayerSelection;
      convokedAt?: Date | null;
      visibleBeforeConvocation?: boolean;
      convocationScheduledAt?: Date | null;
      cancelledAt?: Date | null;
      cancellationNote?: string | null;
    },
  ): Promise<PersistedMatch> {
    const { count } = await this.prisma.matchRecord.updateMany({
      where: { id, educatorId },
      data: {
        ...(input.opponent !== undefined ? { opponent: input.opponent } : {}),
        ...(input.meetingOffsetMinutes !== undefined ? { meetingOffsetMinutes: input.meetingOffsetMinutes } : {}),
        ...(input.meetingTime !== undefined ? { meetingTime: input.meetingTime } : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.dateLabel !== undefined ? { dateLabel: input.dateLabel } : {}),
        ...(input.date !== undefined ? { date: input.date } : {}),
        ...(input.venue !== undefined ? { venue: toPrismaMatchVenue(input.venue) } : {}),
        ...(input.gameFormat !== undefined ? { gameFormat: input.gameFormat } : {}),
        ...(input.formationId !== undefined ? { formationId: input.formationId } : {}),
        ...(input.status !== undefined ? { status: toPrismaMatchStatus(input.status) } : {}),
        ...(input.lineup !== undefined ? { lineup: input.lineup as unknown as Prisma.InputJsonValue } : {}),
        ...(input.captainPlayerId !== undefined ? { captainPlayerId: input.captainPlayerId } : {}),
        ...(input.substitutePlayerIds !== undefined ? { substitutePlayerIds: input.substitutePlayerIds as unknown as Prisma.InputJsonValue } : {}),
        ...(input.attendance !== undefined ? { attendance: input.attendance as unknown as Prisma.InputJsonValue } : {}),
        ...(input.opponentFormationId !== undefined ? { opponentFormationId: input.opponentFormationId } : {}),
        ...(input.goalsFor !== undefined ? { goalsFor: input.goalsFor } : {}),
        ...(input.goalsAgainst !== undefined ? { goalsAgainst: input.goalsAgainst } : {}),
        ...(input.playerStats !== undefined ? { playerStats: input.playerStats as unknown as Prisma.InputJsonValue } : {}),
        ...(input.selectedPlayerIds !== undefined ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
        ...(input.convokedAt !== undefined ? { convokedAt: input.convokedAt } : {}),
        ...(input.visibleBeforeConvocation !== undefined ? { visibleBeforeConvocation: input.visibleBeforeConvocation } : {}),
        ...(input.convocationScheduledAt !== undefined ? { convocationScheduledAt: input.convocationScheduledAt } : {}),
        ...(input.cancelledAt !== undefined ? { cancelledAt: input.cancelledAt } : {}),
        ...(input.cancellationNote !== undefined ? { cancellationNote: input.cancellationNote } : {}),
      },
    });
    if (count === 0) {
      throw new MatchNotFoundError();
    }
    const match = await this.prisma.matchRecord.findUniqueOrThrow({ where: { id } });
    return toPersistedMatch(match);
  }

  async listDueConvocations(now: Date): Promise<Array<{ id: string; educatorId: string }>> {
    return this.prisma.matchRecord.findMany({
      where: { convocationScheduledAt: { lte: now }, cancelledAt: null, status: "scheduled" },
      select: { id: true, educatorId: true },
      orderBy: { convocationScheduledAt: "asc" },
    });
  }

  // Un match venu d'un calendrier (abonné ou non) garde l'UID de son événement : on le retient pour
  // que la resynchronisation ne le recrée pas.
  async remove(id: string, educatorId: string): Promise<void> {
    const match = await this.prisma.matchRecord.findFirst({ where: { id, educatorId }, select: { feedUid: true } });
    if (!match) {
      throw new MatchNotFoundError();
    }
    const feedUid = match.feedUid;
    await this.prisma.$transaction([
      this.prisma.matchRecord.deleteMany({ where: { id, educatorId } }),
      ...(feedUid
        ? [
            this.prisma.dismissedFeedEvent.upsert({
              where: { educatorId_feedUid: { educatorId, feedUid } },
              create: { educatorId, feedUid },
              update: {},
            }),
          ]
        : []),
    ]);
  }
}

// Joueurs concernés : `null` (tout l'effectif) s'écrit NULL en base, pas le JSON `null`.
function toSelectionJson(selection: PlayerSelection): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return selection === null ? Prisma.DbNull : (selection as unknown as Prisma.InputJsonValue);
}

export class PrismaTournamentRepository implements TournamentRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedTournament[]> {
    const records = await this.prisma.tournamentRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return records.map(toPersistedTournament);
  }

  async findById(id: string, educatorId: string): Promise<PersistedTournament | null> {
    const record = await this.prisma.tournamentRecord.findFirst({ where: { id, educatorId } });
    return record === null ? null : toPersistedTournament(record);
  }

  async create(educatorId: string, input: CompetitionCreate): Promise<PersistedTournament> {
    const record = await this.prisma.tournamentRecord.create({
      data: {
        educatorId,
        name: input.name,
        dateLabel: input.dateLabel,
        date: input.date ?? null,
        startTime: input.startTime ?? null,
        endTime: input.endTime ?? null,
        meetingOffsetMinutes: input.meetingOffsetMinutes ?? null,
        location: input.location ?? null,
        result: input.result ?? null,
        ...(input.selectedPlayerIds ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
      },
    });
    return toPersistedTournament(record);
  }

  // Même principe que PrismaMatchRepository.update : `updateMany` vérifie l'appartenance à
  // `educatorId` dans la même requête que l'écriture.
  async update(id: string, educatorId: string, input: CompetitionUpdate): Promise<PersistedTournament> {
    const { count } = await this.prisma.tournamentRecord.updateMany({
      where: { id, educatorId },
      data: {
        ...(input.date !== undefined ? { date: input.date } : {}),
        ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.meetingOffsetMinutes !== undefined ? { meetingOffsetMinutes: input.meetingOffsetMinutes } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.result !== undefined ? { result: input.result } : {}),
        ...(input.selectedPlayerIds !== undefined ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
        ...(input.convokedAt !== undefined ? { convokedAt: input.convokedAt } : {}),
        ...(input.attendance !== undefined ? { attendance: input.attendance as unknown as Prisma.InputJsonValue } : {}),
        ...(input.games !== undefined ? { games: input.games as unknown as Prisma.InputJsonValue } : {}),
        ...(input.lineup !== undefined ? { lineup: input.lineup === null ? Prisma.DbNull : (input.lineup as unknown as Prisma.InputJsonValue) } : {}),
        ...(input.finishedAt !== undefined ? { finishedAt: input.finishedAt } : {}),
        ...(input.cancelledAt !== undefined ? { cancelledAt: input.cancelledAt } : {}),
        ...(input.cancellationNote !== undefined ? { cancellationNote: input.cancellationNote } : {}),
      },
    });
    if (count === 0) {
      throw new TournamentNotFoundError();
    }
    const record = await this.prisma.tournamentRecord.findUniqueOrThrow({ where: { id } });
    return toPersistedTournament(record);
  }

  // Pas de garde-fou "0 ligne supprimée" ici (contrairement à PrismaMatchRepository.remove) :
  // supprimer un tournoi déjà supprimé ou inexistant, ou d'un autre éducateur, ne fait
  // simplement rien plutôt que d'échouer -- une fiche simple sans conséquence en cascade sur
  // d'autres données, contrairement à un match (composition, observations liées).
  async remove(id: string, educatorId: string): Promise<void> {
    await this.prisma.tournamentRecord.deleteMany({ where: { id, educatorId } });
  }
}

export class PrismaPlateauRepository implements PlateauRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedPlateau[]> {
    const records = await this.prisma.plateauRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return records.map(toPersistedPlateau);
  }

  async findById(id: string, educatorId: string): Promise<PersistedPlateau | null> {
    const record = await this.prisma.plateauRecord.findFirst({ where: { id, educatorId } });
    return record === null ? null : toPersistedPlateau(record);
  }

  async create(educatorId: string, input: CompetitionCreate): Promise<PersistedPlateau> {
    const record = await this.prisma.plateauRecord.create({
      data: {
        educatorId,
        name: input.name,
        dateLabel: input.dateLabel,
        date: input.date ?? null,
        startTime: input.startTime ?? null,
        endTime: input.endTime ?? null,
        meetingOffsetMinutes: input.meetingOffsetMinutes ?? null,
        location: input.location ?? null,
        result: input.result ?? null,
        ...(input.selectedPlayerIds ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
      },
    });
    return toPersistedPlateau(record);
  }

  async update(id: string, educatorId: string, input: CompetitionUpdate): Promise<PersistedPlateau> {
    const { count } = await this.prisma.plateauRecord.updateMany({
      where: { id, educatorId },
      data: {
        ...(input.date !== undefined ? { date: input.date } : {}),
        ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
        ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
        ...(input.meetingOffsetMinutes !== undefined ? { meetingOffsetMinutes: input.meetingOffsetMinutes } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.result !== undefined ? { result: input.result } : {}),
        ...(input.selectedPlayerIds !== undefined ? { selectedPlayerIds: toSelectionJson(input.selectedPlayerIds) } : {}),
        ...(input.convokedAt !== undefined ? { convokedAt: input.convokedAt } : {}),
        ...(input.attendance !== undefined ? { attendance: input.attendance as unknown as Prisma.InputJsonValue } : {}),
        ...(input.games !== undefined ? { games: input.games as unknown as Prisma.InputJsonValue } : {}),
        ...(input.lineup !== undefined ? { lineup: input.lineup === null ? Prisma.DbNull : (input.lineup as unknown as Prisma.InputJsonValue) } : {}),
        ...(input.finishedAt !== undefined ? { finishedAt: input.finishedAt } : {}),
        ...(input.cancelledAt !== undefined ? { cancelledAt: input.cancelledAt } : {}),
        ...(input.cancellationNote !== undefined ? { cancellationNote: input.cancellationNote } : {}),
      },
    });
    if (count === 0) {
      throw new PlateauNotFoundError();
    }
    const record = await this.prisma.plateauRecord.findUniqueOrThrow({ where: { id } });
    return toPersistedPlateau(record);
  }

  // Même choix que PrismaTournamentRepository.remove : supprimer une fiche inexistante ou d'un
  // autre éducateur ne fait rien plutôt que d'échouer.
  async remove(id: string, educatorId: string): Promise<void> {
    await this.prisma.plateauRecord.deleteMany({ where: { id, educatorId } });
  }
}

export class PrismaContactMessageRepository implements ContactMessageRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: { name: string; email: string; message: string }): Promise<ContactMessageRecord> {
    const record = await this.prisma.contactMessage.create({ data: input });
    return { id: record.id, name: record.name, email: record.email, message: record.message, createdAt: record.createdAt };
  }

  async list(limit: number): Promise<ContactMessageRecord[]> {
    const records = await this.prisma.contactMessage.findMany({ orderBy: { createdAt: "desc" }, take: limit });
    return records.map((record) => ({
      id: record.id,
      name: record.name,
      email: record.email,
      message: record.message,
      createdAt: record.createdAt,
    }));
  }
}

function toPersonalExercise(record: {
  id: string;
  kind: string;
  theme: string;
  title: string;
  objective: string;
  organization: string;
  instruction: string;
  observable: string;
  photo: string | null;
  skill: string | null;
}): PersonalExercise {
  return {
    id: record.id,
    // Valeurs contrôlées par validatePersonalExercise avant toute écriture.
    kind: record.kind as PersonalExercise["kind"],
    theme: record.theme as PersonalExercise["theme"],
    title: record.title,
    objective: record.objective,
    organization: record.organization,
    instruction: record.instruction,
    observable: record.observable,
    skill: record.skill as PersonalExercise["skill"],
    photo: record.photo,
  };
}

export class PrismaPersonalExerciseRepository implements PersonalExerciseRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersonalExercise[]> {
    const records = await this.prisma.personalExerciseRecord.findMany({ where: { educatorId }, orderBy: { createdAt: "desc" } });
    return records.map(toPersonalExercise);
  }

  async create(educatorId: string, input: PersonalExerciseInput): Promise<PersonalExercise> {
    return toPersonalExercise(await this.prisma.personalExerciseRecord.create({ data: { educatorId, ...input } }));
  }

  async remove(id: string, educatorId: string): Promise<void> {
    await this.prisma.personalExerciseRecord.deleteMany({ where: { id, educatorId } });
  }
}

const clubWithMembers = {
  members: { where: { role: "coach" }, orderBy: { createdAt: "asc" }, select: { id: true, displayName: true } },
} as const;

export class PrismaClubRepository implements ClubRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findForMember(accountId: string): Promise<ClubRecord | null> {
    const account = await this.prisma.educator.findUnique({ where: { id: accountId }, select: { sharingClub: { include: clubWithMembers } } });
    const club = account?.sharingClub;
    return club ? { id: club.id, name: club.name, joinCode: club.joinCode, members: club.members } : null;
  }

  async findIdByJoinCode(joinCode: string): Promise<string | null> {
    return (await this.prisma.club.findUnique({ where: { joinCode }, select: { id: true } }))?.id ?? null;
  }

  async create(accountId: string, name: string, joinCode: string): Promise<ClubRecord> {
    const club = await this.prisma.club.create({ data: { name, joinCode, members: { connect: { id: accountId } } }, include: clubWithMembers });
    return { id: club.id, name: club.name, joinCode: club.joinCode, members: club.members };
  }

  async setMembership(accountId: string, clubId: string | null): Promise<void> {
    await this.prisma.educator.update({ where: { id: accountId }, data: { clubId } });
  }

  async deleteIfEmpty(clubId: string): Promise<void> {
    await this.prisma.club.deleteMany({ where: { id: clubId, members: { none: {} } } });
  }

  async listSharedExercises(clubId: string, accountId: string): Promise<SharedClubExercise[]> {
    // Liste explicite plutôt qu'un NOT sur owner_educator_id : NULL pour un éducateur, la
    // comparaison exclurait tous les membres.
    const ownSpaces = await this.prisma.educator.findMany({ where: { ownerEducatorId: accountId, role: "team" }, select: { id: true } });
    const records = await this.prisma.personalExerciseRecord.findMany({
      where: {
        OR: [{ educator: { clubId } }, { educator: { role: "team", owner: { clubId } } }],
        educatorId: { notIn: [accountId, ...ownSpaces.map((space) => space.id)] },
      },
      include: { educator: { select: { displayName: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return records.map((record) => ({ ...toPersonalExercise(record), authorName: record.educator.displayName }));
  }
}

export class PrismaPlayerEvaluationRepository implements PlayerEvaluationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listByEducator(educatorId: string): Promise<PersistedPlayerEvaluation[]> {
    const records = await this.prisma.playerEvaluationRecord.findMany({
      // Les auto-évaluations des joueurs (source "player") ne sont plus proposées : seules les
      // notes de l’éducateur sont relues, les anciennes restent en base sans être affichées.
      where: { educatorId, source: "coach" },
      orderBy: { createdAt: "desc" },
    });
    return records.map(toPersistedPlayerEvaluation);
  }

  async listByPlayer(playerId: string, educatorId: string): Promise<PersistedPlayerEvaluation[]> {
    const records = await this.prisma.playerEvaluationRecord.findMany({
      where: { playerId, educatorId, source: "coach" },
      orderBy: { createdAt: "desc" },
    });
    return records.map(toPersistedPlayerEvaluation);
  }

  async countByPlayer(playerId: string, educatorId: string, source: PlayerEvaluationSource = "coach", since?: Date): Promise<number> {
    return this.prisma.playerEvaluationRecord.count({ where: { playerId, educatorId, source, ...(since ? { createdAt: { gte: since } } : {}) } });
  }

  async create(
    educatorId: string,
    playerId: string,
    scores: PlayerEvaluationScores,
    source: PlayerEvaluationSource = "coach",
    visionTests: VisionTests = {},
  ): Promise<PersistedPlayerEvaluation> {
    try {
      const record = await this.prisma.playerEvaluationRecord.create({
        data: { educatorId, playerId, scores: scores as unknown as Prisma.InputJsonValue, source, visionTests },
      });
      return toPersistedPlayerEvaluation(record);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") {
        throw new PlayerNotFoundError();
      }
      throw error;
    }
  }

  async update(
    id: string,
    educatorId: string,
    input: { scores?: PlayerEvaluationScores; visionTests?: VisionTests; createdAt?: Date },
  ): Promise<PersistedPlayerEvaluation> {
    // L'éducateur ne réécrit jamais ce que le joueur a déclaré de lui-même.
    const { count } = await this.prisma.playerEvaluationRecord.updateMany({
      where: { id, educatorId, source: "coach" },
      data: {
        ...(input.scores !== undefined ? { scores: input.scores as unknown as Prisma.InputJsonValue } : {}),
        ...(input.visionTests !== undefined ? { visionTests: input.visionTests } : {}),
        ...(input.createdAt !== undefined ? { createdAt: input.createdAt } : {}),
      },
    });
    if (count === 0) {
      throw new PlayerEvaluationNotFoundError();
    }
    const record = await this.prisma.playerEvaluationRecord.findUniqueOrThrow({ where: { id } });
    return toPersistedPlayerEvaluation(record);
  }

  async remove(id: string, educatorId: string): Promise<void> {
    await this.prisma.playerEvaluationRecord.deleteMany({ where: { id, educatorId } });
  }
}
