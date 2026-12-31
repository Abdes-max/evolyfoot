import { hour, limitByAddress } from "@/server/rate-limit";
import { createRedeemTeamShareHandler, createTeamShareGateway } from "@/server/team-share";

// Route publique : le serveur de Vision n'a pas de session. Tous ses éducateurs partagent son adresse,
// d'où une limite plus large que celle d'un visiteur ; Vision limite déjà les essais de chacun.
export async function POST(request: Request): Promise<Response> {
  const tooMany = limitByAddress(request, "team-shared", 120, hour);
  if (tooMany) {
    return tooMany;
  }
  const { gateway, disconnect } = await createTeamShareGateway();
  try {
    return await createRedeemTeamShareHandler(gateway, console.error)(request);
  } finally {
    await disconnect();
  }
}
