import { PlayerNotFoundError } from "./errors";
import type { PlayerRepository, VisionLinkRepository } from "./repositories";

// Lien de lecture vers les notes d'EvolyFoot Vision, créé à l'import de l'équipe (voir TeamShareService).
export class VisionLinkService {
  constructor(
    private readonly playerRepository: Pick<PlayerRepository, "findById">,
    private readonly linkRepository: VisionLinkRepository,
  ) {}

  async isLinked(educatorId: string): Promise<boolean> {
    return (await this.linkRepository.findKey(educatorId)) !== null;
  }

  // Clé à présenter à Vision pour ce joueur, `null` sans lien.
  async keyForPlayer(educatorId: string, playerId: string): Promise<string | null> {
    if (!(await this.playerRepository.findById(playerId, educatorId))) {
      throw new PlayerNotFoundError();
    }
    return this.linkRepository.findKey(educatorId);
  }

  async unlink(educatorId: string): Promise<void> {
    await this.linkRepository.remove(educatorId);
  }
}
