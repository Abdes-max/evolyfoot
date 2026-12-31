import { createAuthGateway, readSessionToken, type PublicEducator } from "@/server/auth";
import { createTeamShareCodeHandler, createTeamShareGateway } from "@/server/team-share";

async function resolveEducator(request: Request): Promise<PublicEducator | null> {
  const token = readSessionToken(request);
  if (!token) {
    return null;
  }
  const { gateway, disconnect } = await createAuthGateway();
  try {
    return await gateway.getEducatorForSession(token);
  } finally {
    await disconnect();
  }
}

export async function POST(request: Request): Promise<Response> {
  const { gateway, disconnect } = await createTeamShareGateway();
  try {
    return await createTeamShareCodeHandler(resolveEducator, gateway, console.error)(request);
  } finally {
    await disconnect();
  }
}
