import { randomInt } from "node:crypto";
import { ValidationError } from "./errors";
import type { PlayerRepository, TeamRepository, TeamShareCodeRepository, VisionLinkRepository } from "./repositories";
import { hashSessionToken } from "./session-token";

const CODE_DURATION_MS = 1000 * 60 * 10; // 10 minutes
const CODE_LENGTH = 8;
// Sans 0/O, 1/I/L : le code est recopié à la main.
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export class TeamShareCodeInvalidError extends Error {
  constructor(message = "Ce code n’est plus valable.") {
    super(message);
    this.name = "TeamShareCodeInvalidError";
  }
}

// Ce que Vision reçoit, et rien d'autre : ni photo, ni date de naissance, ni contact, ni évaluation.
export interface SharedTeam {
  id: string;
  name: string;
  ageGroup: string;
  players: {
    id: string;
    firstName: string;
    lastName: string;
    position: string | null;
    jerseyNumber: string | null;
    preferredFoot: string | null;
  }[];
}

function hashCode(code: string): string {
  return hashSessionToken(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
}

// Partage de l'équipe avec EvolyFoot Vision : l'éducateur crée un code, le recopie dans Vision, qui
// l'échange une seule fois contre l'effectif. Vision n'a ensuite plus aucun accès à EvolyFoot.
export class TeamShareService {
  constructor(
    private readonly teamRepository: Pick<TeamRepository, "findForEducator">,
    private readonly playerRepository: Pick<PlayerRepository, "listByEducator">,
    private readonly codeRepository: TeamShareCodeRepository,
    private readonly linkRepository: Pick<VisionLinkRepository, "save">,
    private readonly now: () => Date = () => new Date(),
  ) {}

  // Un nouveau code annule le précédent.
  async createCode(educatorId: string): Promise<{ code: string; expiresAt: Date }> {
    if (!(await this.teamRepository.findForEducator(educatorId))) {
      throw new ValidationError("Configure d’abord ton équipe.");
    }
    const code = Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
    const expiresAt = new Date(this.now().getTime() + CODE_DURATION_MS);
    await this.codeRepository.replaceForEducator({ educatorId, codeHash: hashCode(code), expiresAt });
    return { code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt };
  }

  // `ratingsKey` : clé que Vision donne en échange pour qu'EvolyFoot lise les notes de ces joueurs.
  async redeem(code: string, ratingsKey?: string): Promise<SharedTeam> {
    const educatorId = await this.codeRepository.consume(hashCode(code), this.now());
    const team = educatorId && (await this.teamRepository.findForEducator(educatorId));
    if (!educatorId || !team) {
      throw new TeamShareCodeInvalidError();
    }
    const players = await this.playerRepository.listByEducator(educatorId);
    if (ratingsKey) {
      await this.linkRepository.save(educatorId, ratingsKey);
    }
    return {
      id: educatorId,
      name: team.profile.name,
      ageGroup: team.profile.ageGroup,
      players: players.map((player) => ({
        id: player.id,
        firstName: player.firstName,
        lastName: player.lastName,
        position: player.position,
        jerseyNumber: player.jerseyNumber,
        preferredFoot: player.preferredFoot,
      })),
    };
  }
}
