import { createAuthGateway, readSessionToken, type PublicEducator } from "@/server/auth";
import { createCalendarFeedGateway, createCalendarFeedHandlers } from "@/server/calendar-feeds";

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

export async function GET(request: Request): Promise<Response> {
  const { gateway } = await createCalendarFeedGateway();
  return createCalendarFeedHandlers(resolveEducator, gateway, console.error).list(request);
}

export async function POST(request: Request): Promise<Response> {
  const { gateway } = await createCalendarFeedGateway();
  return createCalendarFeedHandlers(resolveEducator, gateway, console.error).add(request);
}
