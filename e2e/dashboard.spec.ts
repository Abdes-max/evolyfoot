import { expect, test } from "@playwright/test";
import { diagnosticCriteria } from "@evolyfoot/domain";

// L'application web est désormais protégée par deux garde-fous : apps/web/src/proxy.ts (toute
// page autre que /connexion et /inscription redirige un visiteur sans cookie de session, avant
// même que le JS client ne s'exécute -- une simple présence de cookie, valeur factice acceptée)
// et apps/web/src/app/auth-gate.tsx (un vrai fetch("/api/auth/session") côté client, qui referme
// la faille qu'un cookie sans session réelle en base laisserait ouverte). Ce deuxième garde-fou
// doit donc lui aussi être mocké ici pour que ces parcours -- qui simulent de toute façon
// l'éducateur connecté via `page.route` pour leurs propres données -- puissent atteindre leur
// contenu.
test.beforeEach(async ({ page }) => {
  await page.context().addCookies([{ name: "evolyfoot_session", value: "e2e-fake-session", url: "http://localhost:3000" }]);
  await page.route("**/api/auth/session", (route) =>
    route.fulfill({ json: { educator: { id: "e2e-educator", email: "coach@example.test", displayName: "Coach E2E" } } }),
  );
});

test("l'éducateur accède au fil directeur de sa semaine", async ({ page }) => {
  await page.goto("/app");

  await expect(page.getByRole("heading", { name: "Bonjour Coach," })).toBeVisible();
  await expect(page.getByRole("link", { name: /crée ton équipe/i })).toHaveAttribute("href", "/onboarding");
  await expect(page.getByRole("link", { name: "Préparer ma prochaine séance" })).toBeVisible();
  await expect(page.getByText("Tes ajustements apparaîtront ici.")).toBeVisible();
});

test("l’éducateur configure son équipe avant le diagnostic", async ({ page }) => {
  // La persistance réelle (session + PostgreSQL) est couverte par les tests d'intégration
  // de packages/database et apps/web/src/server ; ce parcours E2E simule un éducateur déjà
  // connecté pour vérifier le câblage client du formulaire sans dépendre d'une base de données.
  await page.route("**/api/team", (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: { profile: null } });
    }
    return route.fulfill({ json: { profile: JSON.parse(route.request().postData() ?? "{}") } });
  });

  await page.goto("/onboarding");
  await page.getByLabel("Nom de l’équipe").fill("FC Horizon");
  await page.getByRole("button", { name: "Mar" }).click();
  await page.getByRole("button", { name: "Jeu" }).click();
  await page.getByRole("button", { name: /valider mon équipe/i }).click();
  await expect(page.getByRole("status")).toContainText("Équipe prête");
});

test("l’éducateur gère l’effectif nominatif de son équipe", async ({ page }) => {
  // Même approche que le test d'onboarding ci-dessus : la persistance réelle est couverte par
  // les tests d'intégration, ce parcours vérifie le câblage client (ajout, renommage, retrait).
  await page.route("**/api/team", (route) =>
    route.fulfill({
      json: { profile: { name: "FC Horizon", ageGroup: "U12", gameFormat: 8, playerCount: 14, sessionsPerWeek: 2, trainingDays: ["Mardi", "Jeudi"] } },
    }),
  );

  let players: Array<{ id: string; firstName: string; lastName: string; name: string }> = [];
  await page.route("**/api/roster", (route) => {
    if (route.request().method() === "POST") {
      const { firstName, lastName } = JSON.parse(route.request().postData() ?? "{}");
      const player = { id: `player-${players.length + 1}`, firstName, lastName, name: `${firstName} ${lastName}`.trim() };
      players = [...players, player];
      return route.fulfill({ status: 201, json: { player } });
    }
    return route.fulfill({ json: { players } });
  });
  await page.route("**/api/roster/*", (route) => {
    const id = route.request().url().split("/").pop();
    if (route.request().method() === "PATCH") {
      const { firstName, lastName } = JSON.parse(route.request().postData() ?? "{}");
      players = players.map((player) => (player.id === id ? { ...player, firstName, lastName, name: `${firstName} ${lastName}`.trim() } : player));
      return route.fulfill({ json: { player: players.find((player) => player.id === id) } });
    }
    players = players.filter((player) => player.id !== id);
    return route.fulfill({ json: { status: "ok" } });
  });

  await page.goto("/equipe");
  // "Foot à 8" apparaît aussi dans le widget saison du sidebar (SidebarIdentity) -- on cible le
  // bandeau propre à cette page pour éviter une requête ambiguë entre les deux.
  await expect(page.locator(".roster-team-summary")).toContainText("Foot à 8");

  await page.getByLabel("Ajouter un joueur").fill("Kylian");
  await page.getByLabel("Nom", { exact: true }).fill("Mbappé");
  await page.getByRole("button", { name: "Ajouter" }).click();
  await expect(page.getByText("Kylian Mbappé")).toBeVisible();

  await page.getByRole("button", { name: "Renommer Kylian Mbappé" }).click();
  await page.getByLabel("Prénom de Kylian Mbappé").fill("Ousmane");
  await page.getByLabel("Nom de Kylian Mbappé", { exact: true }).fill("Dembélé");
  await page.getByRole("button", { name: "Enregistrer" }).click();
  await expect(page.getByText("Ousmane Dembélé")).toBeVisible();

  await page.getByRole("button", { name: "Retirer Ousmane Dembélé" }).click();
  await page.getByRole("button", { name: "Retirer", exact: true }).click();
  await expect(page.getByText("Ousmane Dembélé")).not.toBeVisible();
  await expect(page.getByText("Aucun joueur pour l’instant.")).toBeVisible();

  await page.route("**/api/team/share-code", (route) => route.fulfill({ status: 201, json: { code: "ABCD-2345", expiresAt: "2026-12-31T10:10:00.000Z" } }));
  await page.getByRole("button", { name: "Créer un code" }).click();
  await expect(page.getByText("ABCD-2345")).toBeVisible();
  await expect(page.getByRole("button", { name: "Créer un autre code" })).toBeVisible();
});

test("le diagnostic révèle deux priorités de développement", async ({ page }) => {
  await page.goto("/diagnostic");
  await page.getByRole("button", { name: "Réagir après la perte : Rarement" }).click();
  await page.getByRole("button", { name: "Voir mes priorités" }).click();
  await expect(page.getByRole("status")).toContainText("Récupérer rapidement");
});

test("le plan organise la progression sur quatre semaines", async ({ page }) => {
  await page.goto("/plan");

  await expect(page.getByRole("heading", { name: "Ton premier cycle est prêt." })).toBeVisible();
  await expect(page.getByText("S4", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /préparer la première séance/i })).toBeVisible();
});

test("le coach personnalise, valide puis observe sa séance", async ({ page }) => {
  // La persistance réelle (session + PostgreSQL) est couverte par les tests d'intégration de
  // packages/database et apps/web/src/server ; ce parcours E2E simule un éducateur déjà connecté
  // pour vérifier le câblage client de la validation de séance et d'observation sans dépendre
  // d'une base de données.
  await page.route("**/api/team", (route) => route.fulfill({ json: { profile: null } }));
  await page.route("**/api/diagnostic", (route) => route.fulfill({ json: { scores: null } }));
  await page.route("**/api/sessions", (route) => route.fulfill({ status: 201, json: { session: JSON.parse(route.request().postData() ?? "{}") } }));
  await page.route("**/api/observations", (route) => route.fulfill({ status: 201, json: { report: JSON.parse(route.request().postData() ?? "{}") } }));

  await page.goto("/plan");
  await page.getByRole("link", { name: /préparer la première séance/i }).click();
  await expect(page).toHaveURL(/\/session$/);

  await expect(page.getByLabel("Durée totale : 75 minutes")).toBeVisible();
  await expect(page.getByText("14 joueurs", { exact: true })).toBeVisible();
  await page.locator(".session-run-open").first().click();
  await expect(page.getByText("Organisation", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "← Toute la séance" }).click();
  await page.getByRole("button", { name: "Ajouter 5 minutes" }).first().click();
  await expect(page.getByLabel("Durée totale : 80 minutes")).toBeVisible();
  await page.getByLabel("Rendez-vous (date et heure)").fill("2026-09-15T18:00");
  await page.getByRole("button", { name: "Valider cette séance" }).click();
  await expect(page.getByRole("status")).toContainText("Séance prête");
  await page.getByRole("link", { name: /observer cette séance/i }).click();

  for (const { label } of diagnosticCriteria) {
    await page.getByRole("button", { name: `${label} : En progrès` }).click();
  }

  await page.getByRole("button", { name: /valider l’observation/i }).click();
  await expect(page.getByRole("heading", { name: /garder le cap/i })).toBeVisible();
  await page.getByRole("button", { name: "Appliquer cet ajustement" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Ajustement appliqué à la prochaine séance" })).toContainText(
    "Ajustement appliqué à la prochaine séance",
  );
});

test("l’éducateur retrouve ses séances par créneau du cycle et ouvre celle du calendrier", async ({ page }) => {
  // Persistance réelle couverte par les tests d'intégration ; on simule ici les données de
  // l'éducateur pour vérifier le câblage client : page Séances, créneaux générés / non générés,
  // et pastille du calendrier qui ouvre la bonne séance.
  await page.route("**/api/team", (route) =>
    route.fulfill({
      json: { profile: { name: "FC Horizon", ageGroup: "U12", gameFormat: 8, playerCount: 14, sessionsPerWeek: 2, trainingDays: ["Mardi", "Jeudi"] } },
    }),
  );
  await page.route("**/api/diagnostic", (route) => route.fulfill({ json: { scores: null } }));
  await page.route("**/api/matches", (route) => route.fulfill({ json: { matches: [] } }));
  await page.route("**/api/sessions", (route) =>
    route.fulfill({
      json: {
        sessions: [
          {
            id: "session-mardi-s1",
            title: "Séance du mardi",
            theme: "Récupérer rapidement",
            intention: "x",
            ageGroup: "U12",
            playerCount: 14,
            weekNumber: 1,
            slot: 0,
            blocks: [{ id: "b1", activityId: "welcome-recuperer", durationMinutes: 75 }],
          },
        ],
      },
    }),
  );

  await page.goto("/seances");
  await expect(page.getByRole("heading", { name: "Le cycle de quatre semaines, séance par séance." })).toBeVisible();
  await expect(page.getByRole("link", { name: /ouvrir la séance/i }).first()).toHaveAttribute("href", "/session/session-mardi-s1");
  await expect(page.getByRole("link", { name: /générer cette séance/i }).first()).toHaveAttribute("href", /\/session\?week=1&slot=1/);

  await page.goto("/app");
  await page.getByRole("link", { name: /ouvrir la séance de mardi/i }).click();
  await expect(page).toHaveURL(/\/session\/session-mardi-s1$/);
});

test("l’éducateur parcourt la bibliothèque et consulte le schéma d’un exercice", async ({ page }) => {
  // La bibliothèque d'exercices n'est plus dans le menu : on y entre depuis la page Séances.
  await page.goto("/seances");
  await page.getByRole("link", { name: /parcourir la bibliothèque/i }).click();
  await expect(page).toHaveURL(/\/bibliotheque$/);

  await page.getByRole("button", { name: "Activation" }).click();
  await page.getByRole("heading", { name: "Duel et contre-pression" }).click();
  await expect(page).toHaveURL(/\/bibliotheque\/activation-recuperer$/);

  await expect(page.getByText("But du jeu", { exact: true })).toBeVisible();
  await expect(page.getByText("Presser à deux, jamais seul.")).toBeVisible();
  await page.getByRole("button", { name: "Cet exercice m’a plu" }).click();
  await expect(page.getByRole("status")).toContainText("Merci, c’est noté.");

  await page.getByRole("link", { name: "Bibliothèque", exact: true }).click();
  await expect(page).toHaveURL(/\/bibliotheque$/);
});

test("l’éducateur ouvre son profil, complète une information et la voit enregistrée", async ({ page }) => {
  // Persistance réelle couverte par les tests d'intégration ; ici on vérifie le câblage client de
  // la fiche profil (chargement, passage en édition, PATCH, retour en lecture).
  let stored = {
    id: "e2e-educator",
    email: "coach@example.test",
    displayName: "Coach E2E",
    birthDate: null as string | null,
    club: null as string | null,
    country: null as string | null,
    address: null as string | null,
    phone: null as string | null,
    diploma: null as string | null,
    seasonFormat: null as string | null,
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  await page.route("**/api/profile", (route) => {
    if (route.request().method() === "PATCH") {
      stored = { ...stored, ...JSON.parse(route.request().postData() ?? "{}") };
      return route.fulfill({ json: { profile: stored } });
    }
    return route.fulfill({ json: { profile: stored } });
  });

  await page.goto("/app");
  await page.getByRole("link", { name: "Ouvrir mon profil" }).click();
  await expect(page).toHaveURL(/\/profil$/);
  await expect(page.getByRole("heading", { name: "Coach E2E" })).toBeVisible();

  await page.getByRole("button", { name: "Modifier" }).click();
  await page.getByLabel("Club").fill("FC Horizon");
  await page.getByRole("button", { name: "Enregistrer" }).click();

  await expect(page.getByText("Informations enregistrées.")).toBeVisible();
  await expect(page.getByText("FC Horizon")).toBeVisible();
});

test("l’éducateur ouvre la fiche d’un joueur et enregistre une évaluation datée", async ({ page }) => {
  // Persistance réelle couverte par les tests d'intégration ; on vérifie ici le câblage client :
  // liste effectif → fiche joueur → ajout d'une évaluation qui apparaît dans l'historique.
  await page.route("**/api/team", (route) =>
    route.fulfill({ json: { profile: { name: "FC Horizon", ageGroup: "U12", gameFormat: 8, playerCount: 14, sessionsPerWeek: 2, trainingDays: ["Mardi"] } } }),
  );
  await page.route("**/api/roster", (route) =>
    route.fulfill({ json: { players: [{ id: "player-1", name: "Kylian", photo: null, birthDate: null, phone: null, email: null }] } }),
  );
  const evaluations: Array<Record<string, unknown>> = [];
  await page.route("**/api/player-evaluations**", (route) => {
    const method = route.request().method();
    if (method === "POST") {
      const created = { id: `eval-${evaluations.length + 1}`, ...JSON.parse(route.request().postData() ?? "{}"), createdAt: "2026-09-10T10:00:00.000Z" };
      evaluations.unshift(created);
      return route.fulfill({ status: 201, json: { evaluation: created } });
    }
    if (method === "PATCH") {
      const id = route.request().url().split("/").pop();
      const { date, ...patch } = JSON.parse(route.request().postData() ?? "{}");
      const index = evaluations.findIndex((evaluation) => evaluation.id === id);
      evaluations[index] = { ...evaluations[index], ...patch, ...(date ? { createdAt: date } : {}) };
      return route.fulfill({ json: { evaluation: evaluations[index] } });
    }
    return route.fulfill({ json: { evaluations } });
  });
  await page.route("**/api/player-evaluations/vision**", (route) =>
    route.fulfill({ json: { state: "ready", ratings: { vitesse: { score: 82, testedAt: "2026-09-08T10:00:00.000Z" } } } }),
  );
  const threadMessages: Array<Record<string, unknown>> = [
    { id: "msg-1", authorRole: "player", authorName: "Parent de Kylian", text: "On sera en retard de 10 minutes.", createdAt: "2026-09-09T17:00:00.000Z" },
  ];
  await page.route("**/api/roster/player-1/messages", (route) => {
    if (route.request().method() === "POST") {
      const created = {
        id: "msg-2",
        authorRole: "coach",
        authorName: "Coach E2E",
        text: JSON.parse(route.request().postData() ?? "{}").text,
        createdAt: "2026-09-09T17:05:00.000Z",
      };
      threadMessages.push(created);
      return route.fulfill({ status: 201, json: { message: created } });
    }
    return route.fulfill({ json: { messages: threadMessages } });
  });

  await page.goto("/equipe");
  await page.getByRole("link", { name: "Kylian" }).click();
  await expect(page).toHaveURL(/\/equipe\/player-1$/);
  await expect(page.getByRole("heading", { name: "Kylian" })).toBeVisible();

  // Messagerie avec le joueur/tuteur, sur la fiche joueur.
  await expect(page.getByText("On sera en retard de 10 minutes.")).toBeVisible();
  await page.locator(".messaging-form textarea").fill("Pas de souci, à tout à l'heure !");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByText("Pas de souci, à tout à l'heure !")).toBeVisible();

  // Grille d’observation : cinq comportements remplis donnent la note du tactique.
  await page.getByRole("button", { name: "Noter le tactique avec la grille" }).click();
  const grid = page.locator(".observation-grid").first();
  for (const [index, answer] of ["5, Toujours", "3, Parfois", "4, Souvent", "2, Rarement", "4, Souvent"].entries()) {
    await grid.getByRole("group").nth(index).getByRole("radio", { name: answer }).check();
  }
  await expect(grid.getByText("Tactique : 65/100")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Tactique" })).toHaveValue("65");

  // Vision remplit l’aspect testé ; le tactique noté à la main ne bouge pas.
  await page.getByRole("button", { name: "Calculé par Vision" }).click();
  await expect(page.getByRole("slider", { name: "Vitesse" })).toHaveValue("82");
  await expect(page.getByText("Vision · 8 sept.")).toBeVisible();
  await expect(page.getByRole("slider", { name: "Tactique" })).toHaveValue("65");

  await page.getByRole("button", { name: "Enregistrer cette évaluation" }).click();
  await expect(page.locator(".player-count")).toHaveText("1/10 cette saison");
  await expect(page.getByRole("button", { name: /retirer l’évaluation/i })).toBeVisible();
  await expect(page.locator(".player-evaluation-history").getByText("1 par Vision")).toBeVisible();

  // Modifier une évaluation existante (date + note) plutôt que d'en recréer une.
  await page.locator(".player-evaluation-history").getByRole("button", { name: "Modifier" }).click();
  await expect(page.getByRole("button", { name: "Enregistrer les modifications" })).toBeVisible();
  await page.getByLabel("Date").fill("2026-01-15");
  await page.getByRole("button", { name: "Enregistrer les modifications" }).click();
  await expect(page.locator(".player-evaluation-history").getByText("15 janvier 2026")).toBeVisible();

  // Comparer plusieurs évaluations sur le graphe : la case cochée affiche la légende associée.
  await page.locator(".player-evaluation-compare input").check();
  await expect(page.locator(".radar-chart-legend")).toBeVisible();
});

test("l’éducateur enregistre un tournoi et un plateau depuis Matchs & compétitions", async ({ page }) => {
  await page.route("**/api/team", (route) => route.fulfill({ json: { profile: { name: "FC Horizon", ageGroup: "U12", gameFormat: 8, playerCount: 14 } } }));
  await page.route("**/api/matches", (route) => route.fulfill({ json: { matches: [] } }));
  const tournaments: Array<Record<string, unknown>> = [];
  const plateaux: Array<Record<string, unknown>> = [];
  const competitionRoute = (bucket: Array<Record<string, unknown>>, key: string, listKey: string) => (route: import("@playwright/test").Route) => {
    if (route.request().method() === "POST") {
      const created = { id: `${key}-${bucket.length + 1}`, result: null, ...JSON.parse(route.request().postData() ?? "{}") };
      bucket.unshift(created);
      return route.fulfill({ status: 201, json: { [key]: created } });
    }
    return route.fulfill({ json: { [listKey]: bucket } });
  };
  await page.route("**/api/tournaments", competitionRoute(tournaments, "tournament", "tournaments"));
  await page.route("**/api/plateaux", competitionRoute(plateaux, "plateau", "plateaux"));

  await page.goto("/match");
  await expect(page.getByRole("heading", { name: "Prépare et suis tes matchs." })).toBeVisible();

  await page.getByRole("tab", { name: "Tournois" }).click();
  const tournoiForm = page.locator(".competitions-panel", { hasText: "Tournois" });
  await tournoiForm.getByRole("button", { name: "Ajouter un tournoi" }).click();
  await tournoiForm.getByPlaceholder("Nom du tournoi").fill("Tournoi de printemps");
  await tournoiForm.getByLabel("Date").fill("2027-04-12");
  // Heures de début et de fin, exigées à la création.
  await tournoiForm.getByLabel("Début").fill("09:00");
  await tournoiForm.getByLabel("Fin").fill("17:30");
  await tournoiForm.getByRole("button", { name: "Ajouter" }).click();
  await expect(tournoiForm.getByText("Tournoi de printemps")).toBeVisible();
  await expect(tournoiForm.getByText(/09:00 – 17:30/)).toBeVisible();

  await page.getByRole("tab", { name: "Plateaux" }).click();
  const plateauForm = page.locator(".competitions-panel", { hasText: "Plateaux" });
  await plateauForm.getByRole("button", { name: "Ajouter un plateau" }).click();
  await plateauForm.getByPlaceholder("Nom du plateau").fill("Plateau de rentrée");
  await plateauForm.getByLabel("Date").fill("2027-09-14");
  await plateauForm.getByLabel("Début").fill("10:00");
  await plateauForm.getByLabel("Fin").fill("12:00");
  await plateauForm.getByRole("button", { name: "Ajouter" }).click();
  await expect(plateauForm.getByText("Plateau de rentrée")).toBeVisible();
});

test("l’éducateur ouvre la fiche d’un tournoi depuis sa carte et modifie ses détails", async ({ page }) => {
  await page.route("**/api/team", (route) => route.fulfill({ json: { profile: { name: "FC Horizon", ageGroup: "U12", gameFormat: 8, playerCount: 14 } } }));
  await page.route("**/api/matches", (route) => route.fulfill({ json: { matches: [] } }));
  await page.route("**/api/plateaux", (route) => route.fulfill({ json: { plateaux: [] } }));
  const tournament = {
    id: "tournament-1",
    name: "Tournoi de printemps",
    dateLabel: "12 avril 2027",
    date: "2027-04-12T00:00:00.000Z",
    location: null,
    description: null,
    result: null,
  };
  await page.route("**/api/tournaments", (route) => {
    if (route.request().method() === "POST") {
      return route.fulfill({ status: 201, json: { tournament } });
    }
    return route.fulfill({ json: { tournaments: [tournament] } });
  });
  await page.route("**/api/tournaments/tournament-1", (route) => route.fulfill({ json: { tournament } }));
  let patchBody: Record<string, unknown> | null = null;
  await page.route("**/api/tournaments/tournament-1/details", (route) => {
    patchBody = JSON.parse(route.request().postData() ?? "{}");
    return route.fulfill({ json: { tournament: { ...tournament, ...patchBody } } });
  });

  await page.goto("/match");
  await page.getByRole("tab", { name: "Tournois" }).click();
  await page.getByRole("link", { name: "Tournoi de printemps — Voir le détail" }).click();

  await expect(page).toHaveURL(/\/match\/tournois\/tournament-1$/);
  await expect(page.getByRole("heading", { name: "Tournoi de printemps" })).toBeVisible();

  await page.getByLabel("Lieu").fill("Stade Marius Requier");
  await page.getByLabel("Description").fill("Tournoi U12 sur herbe");
  await page.getByRole("button", { name: "Enregistrer les détails" }).click();

  await expect.poll(() => patchBody).toMatchObject({ location: "Stade Marius Requier", description: "Tournoi U12 sur herbe" });

  await page.getByRole("link", { name: "Retour aux matchs" }).click();
  await expect(page).toHaveURL(/\/match#tournois$/);
  await expect(page.getByRole("tab", { name: "Tournois" })).toHaveAttribute("aria-selected", "true");
});

test("l’éducateur envoie la convocation depuis la fiche d’un match déjà composé", async ({ page }) => {
  await page.route("**/api/roster", (route) =>
    route.fulfill({
      json: {
        players: [
          { id: "player-1", name: "Kylian", photo: null, birthDate: null, phone: null, email: null },
          { id: "player-2", name: "Nael", photo: null, birthDate: null, phone: null, email: null },
        ],
      },
    }),
  );
  await page.route("**/api/matches/match-1", (route) =>
    route.fulfill({
      json: {
        match: {
          id: "match-1",
          opponent: "US Vallée",
          dateLabel: "Samedi 19 septembre",
          meetingTime: "14:30",
          location: "Stade Marius Requier",
          description: null,
          venue: "home",
          gameFormat: 8,
          formationId: "3-3-1",
          status: "scheduled",
          lineup: [
            { slotId: "gk", playerId: "player-1", playerName: "Kylian" },
            { slotId: "d1", playerId: "player-2", playerName: "Nael" },
          ],
          captainPlayerId: null,
          substitutePlayerIds: [],
        },
      },
    }),
  );
  let convokeRequests = 0;
  await page.route("**/api/matches/match-1/convoke", (route) => {
    convokeRequests += 1;
    return route.fulfill({ json: { sentCount: 2 } });
  });

  await page.goto("/match/match-1");
  await expect(page.getByRole("heading", { name: "US Vallée" })).toBeVisible();
  await page.getByRole("button", { name: "Envoyer la convocation" }).click();
  await expect(page.getByText("Convocation envoyée à 2 joueurs.")).toBeVisible();
  expect(convokeRequests).toBe(1);
});

test("l’éducateur rend un match visible avant la convocation et en planifie l’envoi", async ({ page }) => {
  await page.route("**/api/roster", (route) =>
    route.fulfill({ json: { players: [{ id: "player-1", name: "Kylian", photo: null, birthDate: null, phone: null, email: null }] } }),
  );
  const match: Record<string, unknown> = {
    id: "match-2",
    opponent: "FC Rivière",
    dateLabel: "Samedi 19 décembre",
    date: "2099-12-19T14:00:00.000Z",
    location: null,
    description: null,
    venue: "away",
    gameFormat: 8,
    formationId: "3-3-1",
    status: "scheduled",
    lineup: [],
    captainPlayerId: null,
    substitutePlayerIds: [],
    convokedAt: null,
    visibleBeforeConvocation: false,
    convocationScheduledAt: null,
  };
  const patches: Array<Record<string, unknown>> = [];
  await page.route("**/api/matches/match-2/details", (route) => {
    const patch = JSON.parse(route.request().postData() ?? "{}");
    patches.push(patch);
    Object.assign(match, patch);
    return route.fulfill({ json: { match } });
  });
  await page.route("**/api/matches/match-2", (route) => route.fulfill({ json: { match } }));

  await page.goto("/match/match-2");
  await expect(page.getByText("Les joueurs ne voient pas encore le match")).toBeVisible();
  await page.getByLabel("Visible par les joueurs avant la convocation").check();
  await expect(page.getByText("Les joueurs voient le match, sans pouvoir répondre.")).toBeVisible();

  await page.getByLabel("Planifier l’envoi").fill("2099-12-17T18:00");
  await page.getByRole("button", { name: "Planifier l’envoi" }).click();
  await expect(page.getByText(/Envoi planifié/).first()).toBeVisible();
  await page.getByRole("button", { name: "Annuler la planification" }).click();
  await expect(page.getByText("Planification annulée.")).toBeVisible();
  expect(patches.map((patch) => Object.keys(patch)[0])).toEqual(["visibleBeforeConvocation", "convocationScheduledAt", "convocationScheduledAt"]);
});

test("l’éducateur envoie la convocation depuis la fiche d’une séance, à tout l’effectif", async ({ page }) => {
  await page.route("**/api/roster", (route) =>
    route.fulfill({
      json: {
        players: [
          { id: "player-1", name: "Kylian", photo: null, birthDate: null, phone: null, email: null },
          { id: "player-2", name: "Nael", photo: null, birthDate: null, phone: null, email: null },
        ],
      },
    }),
  );
  await page.route("**/api/sessions/session-1", (route) =>
    route.fulfill({
      json: {
        session: {
          id: "session-1",
          title: "Séance du mardi",
          theme: "Récupérer rapidement",
          intention: "x",
          ageGroup: "U12",
          playerCount: 14,
          weekNumber: 1,
          slot: 0,
          blocks: [{ id: "b1", activityId: "welcome-recuperer", durationMinutes: 75 }],
          meetingAt: null,
          location: null,
          description: null,
        },
      },
    }),
  );
  let convokeRequests = 0;
  await page.route("**/api/sessions/session-1/convoke", (route) => {
    convokeRequests += 1;
    return route.fulfill({ json: { sentCount: 2 } });
  });
  const detailsBodies: unknown[] = [];
  await page.route("**/api/sessions/session-1/details", (route) => {
    detailsBodies.push(route.request().postDataJSON());
    return route.fulfill({ json: { session: {} } });
  });
  await page.route("**/api/places**", (route) => route.fulfill({ json: { places: [] } }));

  await page.goto("/session/session-1");
  await expect(page.getByRole("heading", { name: "Ajuste ta séance." })).toBeVisible();
  // Sans lieu, le premier clic prévient au lieu d'envoyer.
  await page.getByRole("button", { name: "Envoyer la convocation" }).click();
  await expect(page.getByText(/Aucun lieu renseigné/).first()).toBeVisible();
  expect(convokeRequests).toBe(0);

  // Le lieu saisi mais pas encore enregistré part avec la convocation.
  await page.getByRole("combobox", { name: /^Lieu/ }).fill("Stade Marius Requier");
  await expect(page.getByText(/Lieu indiqué : Stade Marius Requier/)).toBeVisible();
  // L’aperçu de carte s’affiche une fois la saisie posée, avant que l’éducateur n’atteigne le bouton.
  await expect(page.getByRole("button", { name: "Afficher les cartes" })).toBeVisible();
  await page.getByRole("button", { name: "Envoyer la convocation" }).click();
  await expect(page.getByText("Convocation envoyée à 2 joueurs.")).toBeVisible();
  expect(detailsBodies).toEqual([{ location: "Stade Marius Requier", description: null }]);
  expect(convokeRequests).toBe(1);
});

test("un visiteur non connecté découvre la vitrine sur la page d'accueil", async ({ page }) => {
  // La page d'accueil est publique : pas de cookie de session, pas de redirection vers /connexion.
  await page.context().clearCookies();
  // Le beforeEach simule un éducateur connecté -- on l'annule ici pour rester un vrai visiteur
  // (sinon AuthedRedirect renverrait vers /app).
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null } }));
  await page.goto("/");

  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: /prépare des séances qui font progresser/i })).toBeVisible();
  await expect(page.getByRole("link", { name: "Essayer gratuitement" }).first()).toHaveAttribute("href", "/inscription");
  await expect(page.getByRole("link", { name: "Éducateurs" }).first()).toHaveAttribute("href", "/educateurs");

  // Le pied de page porte la navigation complète à toutes les tailles (le menu du header est
  // masqué sous 820px en attendant un menu mobile dédié).
  await page.locator(".m-footer").getByRole("link", { name: "Tarifs" }).click();
  await expect(page).toHaveURL(/\/tarifs$/);
  await expect(page.getByRole("heading", { name: /un prix simple, moins cher à chaque équipe ajoutée/i })).toBeVisible();
});

test("le visiteur compare les fréquences de paiement sur /tarifs", async ({ page }) => {
  await page.context().clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null, role: null } }));
  await page.goto("/tarifs");

  const coachPrice = page.locator(".m-plan-featured .m-plan-price");

  // Sélectionné par défaut : à la saison, le moins cher.
  await expect(coachPrice).toContainText("59 €");

  await page.getByRole("radio", { name: "Mensuel" }).click();
  await expect(coachPrice).toContainText("7,90 €");
  await expect(page.getByText(/Équipe supplémentaire/)).toContainText("3,90 €");
});

test("les pages légales sont publiques et affichent leurs sections", async ({ page }) => {
  await page.context().clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null, role: null } }));

  await page.goto("/mentions-legales");
  await expect(page).toHaveURL(/\/mentions-legales$/);
  await expect(page.getByRole("heading", { name: "Mentions légales", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Éditeur du site" })).toBeVisible();

  await page.locator(".m-footer").getByRole("link", { name: "Confidentialité" }).click();
  await expect(page).toHaveURL(/\/confidentialite$/);
  await expect(page.getByRole("heading", { name: "Droits des personnes" })).toBeVisible();

  await page.locator(".m-footer").getByRole("link", { name: "CGU" }).click();
  await expect(page).toHaveURL(/\/cgu$/);
  await expect(page.getByRole("heading", { name: "Compte joueur / tuteur" })).toBeVisible();
});

test("l'image de partage de la vitrine se génère correctement", async ({ page }) => {
  await page.context().clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null, role: null } }));
  await page.goto("/");

  // L'URL exacte de l'image porte un hash généré au build (`/opengraph-image-xxxxx`) : on la lit
  // depuis la balise og:image plutôt que de la coder en dur.
  const ogImageUrl = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(ogImageUrl).toBeTruthy();

  const response = await page.request.get(ogImageUrl!);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toContain("image/png");
});

test("un visiteur envoie un message depuis le formulaire de contact", async ({ page }) => {
  await page.context().clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null, role: null } }));

  let received: unknown = null;
  await page.route("**/api/contact", async (route) => {
    received = route.request().postDataJSON();
    await route.fulfill({ status: 201, json: { status: "ok" } });
  });

  await page.goto("/contact");
  // pressSequentially plutôt que fill : sur WebKit, un fill() sur ce champ peut se voir vidé par
  // le fill() suivant (bizarrerie connue du driver Playwright, pas un bug de l'application).
  await page.getByLabel("Ton nom").pressSequentially("Camille Éducatrice");
  await page.getByLabel("Adresse e-mail").fill("camille@example.test");
  await page.getByLabel("Ton message").fill("Une idée pour la bibliothèque d’exercices.");
  await page.getByRole("button", { name: "Envoyer le message" }).click();

  await expect(page.getByText(/message envoyé/i)).toBeVisible();
  expect(received).toEqual({
    name: "Camille Éducatrice",
    email: "camille@example.test",
    message: "Une idée pour la bibliothèque d’exercices.",
  });
});

test("les fichiers SEO restent publics (pas de redirection vers /connexion)", async ({ page }) => {
  await page.context().clearCookies();

  const sitemap = await page.request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(await sitemap.text()).toContain("<urlset");

  const robots = await page.request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toContain("Sitemap:");
});

test("le visiteur navigue dans la vitrine via le menu (mobile) ou la nav (desktop)", async ({ page, isMobile }) => {
  await page.context().clearCookies();
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: { educator: null, role: null } }));
  await page.goto("/");

  if (isMobile) {
    await page.getByRole("button", { name: "Ouvrir le menu" }).click();
    await page.locator(".m-menu-panel").getByRole("link", { name: "Méthode" }).click();
  } else {
    await page.locator(".m-nav").getByRole("link", { name: "Méthode" }).click();
  }
  await expect(page).toHaveURL(/\/methode$/);
  await expect(page.getByRole("heading", { name: /une boucle claire/i })).toBeVisible();
});

test("un coach invite un tuteur, qui crée son compte et arrive sur son espace joueur", async ({ page }) => {
  // Parcours client de bout en bout, données simulées : fiche joueur → génération du lien →
  // page /rejoindre → création du compte joueur → /joueur.
  await page.route("**/api/roster", (route) =>
    route.fulfill({ json: { players: [{ id: "player-1", name: "Kylian", photo: null, birthDate: null, phone: null, email: null }] } }),
  );
  await page.route("**/api/player-evaluations**", (route) => route.fulfill({ json: { evaluations: [] } }));
  await page.route("**/api/invites", (route) =>
    route.fulfill({ status: 201, json: { url: "http://localhost:3000/rejoindre/tok-123", expiresAt: "2026-09-24T00:00:00.000Z" } }),
  );

  await page.goto("/equipe/player-1");
  await page.getByRole("button", { name: "Générer un lien d’invitation" }).click();
  await expect(page.getByLabel("Lien d’invitation")).toHaveValue(/\/rejoindre\/tok-123$/);

  // Le tuteur ouvre le lien (pas de session tant qu'il n'a pas créé son compte).
  await page.context().clearCookies();
  let registered = false;
  await page.route("**/api/auth/session", (route) => route.fulfill({ json: registered ? { educator: null, role: "player" } : { educator: null, role: null } }));
  await page.route("**/api/invites/tok-123", (route) =>
    route.fulfill({ json: { invite: { playerName: "Kylian", teamName: "FC Horizon", coachName: "Coach E2E" } } }),
  );
  await page.route("**/api/auth/register-player", (route) => {
    registered = true;
    // Le cookie de session laisse le proxy autoriser /joueur ; AuthGate confirme ensuite le rôle.
    return route.fulfill({
      status: 201,
      headers: { "set-cookie": "evolyfoot_session=e2e-player-session; Path=/" },
      json: { account: { role: "player" } },
    });
  });
  await page.route("**/api/joueur", (route) =>
    route.fulfill({
      json: {
        dashboard: {
          player: { id: "player-1", name: "Kylian", photo: null, position: "Attaquant", jerseyNumber: "10", preferredFoot: "Droit" },
          season: { matches: 3, goals: 2, assists: 1 },
          team: { name: "FC Horizon", ageGroup: "U12", trainingDays: ["Mardi"] },
          evaluations: [
            {
              id: "eval-2",
              scores: { technique: 80, passe: 70, vitesse: 60, agilite: 90, physique: 70, tactique: 60, mental: 80, tir: 70 },
              createdAt: "2026-09-10T00:00:00.000Z",
            },
            {
              // Évaluation d'avant l'ajout de l'agilité.
              id: "eval-1",
              scores: { technique: 50, passe: 50, vitesse: 50, physique: 50, tactique: 50, mental: 50, tir: 50 },
              createdAt: "2026-08-01T00:00:00.000Z",
            },
          ],
          trainingAttendance: { present: 0, absent: 0, total: 0, rate: 0 },
          matchAttendance: { present: 0, absent: 0, total: 0, rate: 0 },
          upcomingMatches: [
            {
              id: "m1",
              opponent: "US Vallée",
              dateLabel: "Samedi 19 septembre",
              date: "2026-09-19T14:30:00.000Z",
              meetingTime: "14:30",
              location: "Stade Marius Requier, Aix-en-Provence",
              description: "Brassage journée 1 (triangulaire)",
              venue: "home",
              convoked: true,
              myStatus: null,
            },
          ],
          trainingSlots: [],
          trainingSessions: [
            {
              id: "s1",
              title: "Conserver le ballon",
              dateLabel: "Mardi 15 septembre",
              date: "2026-09-15T18:00:00.000Z",
              meetingTime: "18:00",
              location: "Stade Marius Requier, Aix-en-Provence",
              description: "Prévoir crampons moulés, terrain synthétique.",
              myStatus: null,
            },
          ],
          competitions: [{ id: "p1", type: "plateau", name: "Plateau de rentrée", dateLabel: "Dimanche 20 septembre", date: "2026-09-20T00:00:00.000Z" }],
        },
      },
    }),
  );
  let rsvp: { matchId: string; status: string; comment?: string | null } | null = null;
  await page.route("**/api/joueur/rsvp", (route) => {
    rsvp = JSON.parse(route.request().postData() ?? "{}");
    return route.fulfill({ json: { status: "ok" } });
  });
  let sessionRsvp: { sessionId: string; status: string; comment?: string | null } | null = null;
  await page.route("**/api/joueur/rsvp-seance", (route) => {
    sessionRsvp = JSON.parse(route.request().postData() ?? "{}");
    return route.fulfill({ json: { status: "ok" } });
  });

  await page.goto("/rejoindre/tok-123");
  await expect(page.getByRole("heading", { name: /suis la progression de kylian/i })).toBeVisible();
  await page.getByLabel("Ton nom").fill("Parent de Kylian");
  await page.getByLabel("Adresse e-mail").fill("parent@example.test");
  await page.getByLabel(/mot de passe/i).fill("un-mot-de-passe");
  await page.getByRole("button", { name: /créer mon accès/i }).click();

  await expect(page).toHaveURL(/\/joueur$/);
  await expect(page.getByRole("heading", { name: "Kylian" })).toBeVisible();

  // Barre de navigation fixe à 3 onglets (Mon enfant / Calendrier / Messages).
  const tabBar = page.locator(".player-tab-bar");
  await expect(tabBar.getByRole("link", { name: "Mon enfant" })).toHaveClass(/active/);

  // Onglet Calendrier : calendrier de la semaine, convocations et compétitions.
  await tabBar.getByRole("link", { name: "Calendrier" }).click();
  await expect(page).toHaveURL(/\/joueur\/calendrier$/);
  await expect(page.getByRole("heading", { name: "Calendrier de la semaine" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Mes convocations" })).toBeVisible();
  await expect(page.getByText("Plateau de rentrée")).toBeVisible();
  await expect(page.getByText("US Vallée")).toBeVisible();
  // Badge de réponse orange tant que le tuteur n'a pas répondu -- une pour la séance, une pour le
  // match, toutes deux "en attente" au départ.
  await expect(page.getByText("En attente de réponse")).toHaveCount(2);

  // "Mes séances" : même page de détail, icônes + plan de l'adresse, réponse binaire -- toujours
  // "convoquée" (pas de composition retenue pour une séance, toute l'équipe est attendue).
  await page
    .locator(".player-space-matches")
    .getByRole("link", { name: /Conserver le ballon/ })
    .click();
  await expect(page).toHaveURL(/\/joueur\/seances\/s1$/);
  await expect(page.locator(".player-match-detail")).toContainText("Conserver le ballon");
  await expect(page.locator(".player-match-detail")).toContainText("Stade Marius Requier, Aix-en-Provence");
  await expect(page.locator(".player-match-detail")).toContainText("18:00");
  await expect(page.locator(".map-embed iframe")).toHaveCount(0);
  await page.getByRole("button", { name: "Afficher les cartes" }).click();
  await expect(page.locator(".map-embed iframe")).toBeVisible();
  await expect(page.locator(".player-tab-bar")).toHaveCount(0);
  await page.getByRole("button", { name: "Absent" }).click();
  await page.getByLabel("Motif").selectOption("injured");
  await page.getByLabel(/commentaire/i).fill("Cheville qui tire");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect.poll(() => sessionRsvp).toEqual({ sessionId: "s1", status: "injured", comment: "Cheville qui tire" });
  await page.getByRole("link", { name: "← Retour" }).click();
  await expect(page).toHaveURL(/\/joueur\/calendrier$/);

  // Réponse du joueur/tuteur à la convocation depuis "Mes convocations" : ouvre une vraie page
  // (/joueur/matches/:id), pas un panneau superposé -- et sans barre de navigation (page de
  // détail, comme match-prep-view.tsx côté coach).
  await page
    .locator(".player-space-matches")
    .getByRole("link", { name: /US Vallée/ })
    .click();
  await expect(page).toHaveURL(/\/joueur\/matches\/m1$/);
  await expect(page.locator(".player-match-detail")).toContainText("US Vallée");
  await expect(page.locator(".player-match-detail")).toContainText("Stade Marius Requier, Aix-en-Provence");
  await expect(page.locator(".player-match-detail")).toContainText("14:30");
  await expect(page.locator(".player-tab-bar")).toHaveCount(0);
  // Réponse binaire : "Absent" ouvre une popup pour préciser le motif et un commentaire à
  // destination du coach.
  await page.getByRole("button", { name: "Absent" }).click();
  await page.getByLabel("Motif").selectOption("sick");
  await page.getByLabel(/commentaire/i).fill("Fièvre depuis hier soir");
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect.poll(() => rsvp).toEqual({ matchId: "m1", status: "sick", comment: "Fièvre depuis hier soir" });
  await page.getByRole("link", { name: "← Retour" }).click();
  await expect(page).toHaveURL(/\/joueur$/);

  // Cliquer sur l'événement du calendrier ouvre la même page de détail.
  await tabBar.getByRole("link", { name: "Calendrier" }).click();
  await page.getByRole("link", { name: "Voir le détail du match contre US Vallée" }).click();
  await expect(page).toHaveURL(/\/joueur\/matches\/m1$/);
  await expect(page.locator(".player-match-detail")).toContainText("US Vallée");
  await page.getByRole("button", { name: "Présent" }).click();
  await expect.poll(() => rsvp).toEqual({ matchId: "m1", status: "present", comment: null });
  await page.getByRole("link", { name: "← Retour" }).click();

  // Onglet Messages : fil de discussion avec le coach.
  const threadMessages = [
    { id: "msg-1", authorRole: "coach", authorName: "Coach E2E", text: "Bienvenue dans l'équipe !", createdAt: "2026-09-10T18:00:00.000Z" },
  ];
  await page.route("**/api/joueur/messages", (route) => {
    if (route.request().method() === "POST") {
      const body = JSON.parse(route.request().postData() ?? "{}");
      const created = { id: "msg-2", authorRole: "player", authorName: "Parent de Kylian", text: body.text, createdAt: "2026-09-10T18:05:00.000Z" };
      threadMessages.push(created);
      return route.fulfill({ status: 201, json: { message: created } });
    }
    return route.fulfill({ json: { messages: threadMessages } });
  });
  await page.locator(".player-tab-bar").getByRole("link", { name: "Messages" }).click();
  await expect(page).toHaveURL(/\/joueur\/messages$/);
  await expect(page.getByText("Bienvenue dans l'équipe !")).toBeVisible();
  await page.locator(".messaging-form textarea").fill("Merci, on est impatients !");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByText("Merci, on est impatients !")).toBeVisible();

  // Retour à l'onglet Mon enfant pour comparer plusieurs évaluations sur le radar, en lecture
  // seule (pas de bouton ajouter/modifier/retirer côté joueur/tuteur).
  await page.locator(".player-tab-bar").getByRole("link", { name: "Mon enfant" }).click();
  await expect(page).toHaveURL(/\/joueur$/);
  await expect(page.getByRole("heading", { name: "Ma progression" })).toBeVisible();
  await expect(page.getByRole("button", { name: /modifier|retirer/i })).toHaveCount(0);
  await page.locator(".player-space-history .player-evaluation-compare input").last().check();
  await expect(page.locator(".player-space-progress .radar-chart-legend")).toBeVisible();
  // L'auto-évaluation a été retirée : le joueur/tuteur ne fait que consulter les notes du coach.
  await expect(page.getByRole("heading", { name: "Mon auto-évaluation" })).toHaveCount(0);
});
