import { createAuthGateway, readSessionToken, type PublicEducator } from "@/server/auth";
import { createCalendarFeedGateway, createCalendarFeedHandlers } from "@/server/calendar-feeds";

type RouteParams = { params: Promise<{ id: string }> };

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

export async function DELETE(request: Request, { params }: RouteParams): Promise<Response> {
  const { id } = await params;
  const { gateway } = await createCalendarFeedGateway();
  return createCalendarFeedHandlers(resolveEducator, gateway, console.error).remove(request, id);
}
