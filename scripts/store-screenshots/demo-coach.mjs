// Compte coach de démonstration pour les captures des fiches store : créé à chaque lancement sur
// l'API locale (jamais la production), avec une équipe, un effectif, un diagnostic et une saison
// lancée, pour que les écrans montrent une vraie utilisation de l'appli.
import { randomBytes } from "node:crypto";

const PLAYERS = [
  ["Lucas", "Martin"],
  ["Nathan", "Bernard"],
  ["Yanis", "Petit"],
  ["Inès", "Robert"],
  ["Adam", "Richard"],
  ["Léo", "Durand"],
  ["Sacha", "Moreau"],
  ["Rayan", "Laurent"],
  ["Jade", "Simon"],
  ["Noah", "Michel"],
  ["Ilyes", "Lefebvre"],
  ["Tom", "Garcia"],
  ["Lina", "Roux"],
  ["Hugo", "Fournier"],
];

async function call(api, path, { token, method = "GET", body } = {}) {
  const response = await fetch(`${api}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-client-platform": "mobile",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

export async function createDemoCoach(api, today = new Date()) {
  const suffix = randomBytes(4).toString("hex");
  const registered = await call(api, "/api/auth/register", {
    method: "POST",
    body: { email: `demo-${suffix}@evolyfoot.test`, password: randomBytes(12).toString("hex"), displayName: "Karim" },
  });
  const token = registered.sessionToken;

  await call(api, "/api/team", {
    token,
    method: "PUT",
    body: { name: "Les Aiglons U11", ageGroup: "U11", gameFormat: 8, playerCount: PLAYERS.length, sessionsPerWeek: 2, trainingDays: ["Mardi", "Jeudi"] },
  });
  for (const [firstName, lastName] of PLAYERS) {
    await call(api, "/api/roster", { token, method: "POST", body: { firstName, lastName } });
  }
  await call(api, "/api/diagnostic", {
    token,
    method: "PUT",
    body: { availability: 3, scanning: 2, progression: 3, reactionAfterLoss: 2 },
  });

  // Saison commencée il y a 8 semaines (lundi), pour une grille déjà bien avancée.
  const start = new Date(today);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7) - 7 * 8);
  const startDate = start.toISOString().slice(0, 10);
  await call(api, "/api/season-program", {
    token,
    method: "PUT",
    body: { priorities: ["Récupérer rapidement", "Progresser ensemble"], startDate },
  });

  // La pastille « Guide de configuration » n'a pas sa place sur une capture de store.
  await call(api, "/api/setup-guide/dismiss", { token, method: "POST" });

  return { token };
}

/** Compose le match à venir (foot à 8 en 3-3-1, un joueur déplacé à la main) et renvoie son identifiant. */
export async function composeUpcomingMatch(api, token) {
  const { matches } = await call(api, "/api/matches", { token });
  const { players } = await call(api, "/api/roster", { token });
  const match = matches.find((candidate) => candidate.status !== "played");
  const slots = ["goalkeeper-1", "defender-1", "defender-2", "defender-3", "midfielder-1", "midfielder-2", "midfielder-3", "attacker-1"];
  // Un gardien, trois défenseurs, trois milieux, un attaquant, dans l'ordre de PLAYERS.
  const starters = [9, 3, 5, 7, 4, 6, 0, 1];
  const named = players.map((player) => ({ id: player.id, name: player.name ?? `${player.firstName} ${player.lastName}` }));
  await call(api, `/api/matches/${match.id}`, {
    token,
    method: "PUT",
    body: {
      lineup: slots.map((slotId, index) => ({
        slotId,
        playerId: named[starters[index]].id,
        playerName: named[starters[index]].name,
        ...(slotId === "midfielder-2" ? { x: 150, y: 255 } : {}),
      })),
      captainPlayerId: named[6].id,
      substitutePlayerIds: [2, 8, 10].map((index) => named[index].id),
    },
  });
  return match.id;
}
