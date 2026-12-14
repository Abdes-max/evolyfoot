import { CalendarFeedNotFoundError, TeamNotFoundError, ValidationError } from "@evolyfoot/database";
import { describe, expect, it } from "vitest";
import { createCalendarFeedHandlers, type CalendarFeedGateway, type CalendarFeedView } from "./calendar-feeds";

const educator = { id: "educator-1", email: "coach@example.test", displayName: "Coach" };
const authenticated = async () => educator;
const anonymous = async () => null;
const feed: CalendarFeedView = {
  id: "feed-1",
  url: "http://media.fff.fr/calendars/2026/eq/1625_FA_6.ics",
  name: "U11 Championnat",
  createdAt: "2026-12-14T12:00:00.000Z",
  lastSyncedAt: "2026-12-14T12:00:00.000Z",
  lastEventCount: 12,
  lastError: null,
  upcomingMatchCount: 8,
};

function post(body: unknown): Request {
  return new Request("https://evolyfoot.test/api/team/calendar-feeds", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function gateway(overrides: Partial<CalendarFeedGateway> = {}): CalendarFeedGateway {
  return {
    list: async () => [feed],
    add: async () => [feed],
    remove: async () => 8,
    ...overrides,
  };
}

describe("createCalendarFeedHandlers", () => {
  it("exige une session", async () => {
    const handlers = createCalendarFeedHandlers(anonymous, gateway(), () => undefined);
    expect((await handlers.list(new Request("https://evolyfoot.test"))).status).toBe(401);
    expect((await handlers.add(post({ url: feed.url }))).status).toBe(401);
    expect((await handlers.remove(new Request("https://evolyfoot.test"), "feed-1")).status).toBe(401);
  });

  it("liste, ajoute (lien obligatoire) et supprime en renvoyant le nombre de matchs retirés", async () => {
    const received: unknown[] = [];
    const handlers = createCalendarFeedHandlers(
      authenticated,
      gateway({
        add: async (id, url) => {
          received.push(["add", id, url]);
          return [feed];
        },
        remove: async (id, feedId) => {
          received.push(["remove", id, feedId]);
          return 8;
        },
      }),
      () => undefined,
    );

    expect(await (await handlers.list(new Request("https://evolyfoot.test"))).json()).toEqual({ feeds: [feed] });
    expect((await handlers.add(post({}))).status).toBe(400);
    const added = await handlers.add(post({ url: "webcal://media.fff.fr/calendars/2026/eq/1625_FA_6.ics" }));
    expect(added.status).toBe(201);
    expect(await (await handlers.remove(new Request("https://evolyfoot.test"), "feed-1")).json()).toEqual({ removedMatches: 8 });
    expect(received).toEqual([
      ["add", "educator-1", "webcal://media.fff.fr/calendars/2026/eq/1625_FA_6.ics"],
      ["remove", "educator-1", "feed-1"],
    ]);
  });

  it("répond 400 pour un calendrier refusé, 404 introuvable ou sans équipe, 500 sinon", async () => {
    const failing = (error: unknown) =>
      createCalendarFeedHandlers(
        authenticated,
        gateway({ add: async () => Promise.reject(error), remove: async () => Promise.reject(error) }),
        () => undefined,
      );
    const refused = await failing(new ValidationError("Ce calendrier ne contient aucun match.")).add(post({ url: feed.url }));
    expect(refused.status).toBe(400);
    expect((await refused.json()).error).toBe("Ce calendrier ne contient aucun match.");
    expect((await failing(new CalendarFeedNotFoundError()).remove(new Request("https://evolyfoot.test"), "x")).status).toBe(404);
    expect((await failing(new TeamNotFoundError()).add(post({ url: feed.url }))).status).toBe(404);
    expect((await failing(new Error("boom")).add(post({ url: feed.url }))).status).toBe(500);
  });
});
