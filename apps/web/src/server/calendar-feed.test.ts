import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readCalendarFeed } from "./calendar-feed";

const { get, lookup } = vi.hoisted(() => ({ get: vi.fn(), lookup: vi.fn() }));
vi.mock("node:dns", () => ({ lookup, default: { lookup } }));
vi.mock("node:https", () => ({ get, default: { get } }));

const publicFeed = "https://calendar.example/team.ics";

function mockResponse(statusCode: number, headers: Record<string, string>, body = "") {
  const response = Object.assign(Readable.from([body]), { statusCode, headers });
  get.mockImplementationOnce((_url, _options, callback: (value: typeof response) => void) => {
    queueMicrotask(() => callback(response));
    return new EventEmitter();
  });
}

describe("readCalendarFeed", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("importe un calendrier et suit une redirection relative", async () => {
    mockResponse(302, { location: "/new.ics" });
    mockResponse(
      200,
      {},
      [
        "BEGIN:VCALENDAR",
        "X-WR-CALNAME:U11 Championnat",
        "BEGIN:VEVENT",
        "UID:1",
        "DTSTART:20270109T150000Z",
        "SUMMARY:Match amical",
        "END:VEVENT",
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
    );

    const result = await readCalendarFeed("coach-public", publicFeed);
    expect(result.events).toHaveLength(1);
    expect(result).toMatchObject({ name: "U11 Championnat", error: null });
    expect(get.mock.calls[1]?.[0]).toEqual(new URL("https://calendar.example/new.ics"));
  });

  it("refuse les adresses non publiques avant d'ouvrir une connexion", async () => {
    expect(await readCalendarFeed("coach-private", "https://[::1]/team.ics")).toMatchObject({ events: [], error: expect.stringMatching(/inaccessible/) });
    expect(get).not.toHaveBeenCalled();
  });

  it("contrôle la destination après une redirection", async () => {
    mockResponse(302, { location: "https://[::1]/team.ics" });

    expect((await readCalendarFeed("coach-redirect", publicFeed)).events).toEqual([]);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("signale un serveur qui refuse l'accès ou une page qui n'est pas un calendrier", async () => {
    mockResponse(403, {});
    expect(await readCalendarFeed("coach-403", publicFeed)).toMatchObject({ events: [], error: expect.stringMatching(/refuse l'abonnement automatique/) });
    mockResponse(500, {});
    expect(await readCalendarFeed("coach-500", publicFeed)).toMatchObject({ events: [], error: expect.stringMatching(/inaccessible/) });
    mockResponse(200, {}, "<html>Maintenance</html>");
    expect(await readCalendarFeed("coach-html", publicFeed)).toMatchObject({ events: [], error: expect.stringMatching(/pas un calendrier/) });
  });

  it("transmet à la socket l’adresse issue de la résolution qu’il a contrôlée", async () => {
    const address = "1.1.1.1";
    lookup.mockImplementation((_host, _options, callback) => callback(null, address, 4));
    const onLookup = vi.fn();
    get.mockImplementationOnce((_url, options) => {
      const request = new EventEmitter();
      queueMicrotask(() => {
        options.lookup("calendar.example", {}, onLookup);
        request.emit("error", new Error("Fin du test sans connexion réseau"));
      });
      return request;
    });

    await readCalendarFeed("coach-dns", publicFeed);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(onLookup).toHaveBeenCalledWith(null, address, 4);
  });
});
