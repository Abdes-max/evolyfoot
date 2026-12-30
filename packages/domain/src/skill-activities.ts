import { buildCourse, ladderCell, pace, type CourseInput, type CourseProp, type Spot } from "./skill-course";
import type { TrainingActivity } from "./training-session";

// Exercices de motricité (courir, sauter, freiner, changer de direction) et de coordination (rythme, dissociation, appuis
// avec ballon), du plus simple au plus complexe dans chaque liste : la routine de la saison suit cet ordre.
export type SkillFocus = "motricite" | "coordination";

export const skillFocusLabels: Readonly<Record<SkillFocus, string>> = { motricite: "Motricité", coordination: "Coordination" };

const kindLabels = { welcome: "Accueil", activation: "Activation", main: "Situation principale", game: "Jeu" } as const;

// Temps de séance affiché pour un exercice : « Motricité » ou « Coordination » plutôt qu'« Activation ».
export function activityKindLabel(activity: { readonly kind: keyof typeof kindLabels; readonly skill?: SkillFocus | null }): string {
  return activity.skill ? skillFocusLabels[activity.skill] : kindLabels[activity.kind];
}

type SkillDetails = Pick<
  TrainingActivity,
  "title" | "objective" | "organization" | "instruction" | "observable" | "rules" | "coachingPoints" | "equipment" | "fieldSize"
>;

function skill(id: string, focus: SkillFocus, details: SkillDetails, course: CourseInput): TrainingActivity {
  return { id, kind: "activation", skill: focus, compatibleThemes: [], defenderCount: 0, hasGoalkeeper: false, ...details, diagram: buildCourse(course) };
}

const row = (kind: "hoop" | "hurdle" | "flatHurdle" | "cone" | "plot", spots: ReadonlyArray<readonly [number, number]>): CourseProp[] =>
  spots.map(([x, y]) => ({ kind, x, y }));
const hops = (...spots: ReadonlyArray<readonly [number, number]>): Spot[] => spots.map(([x, y]) => [x, y, "hop"]);
const ladder = (x: number, y: number, cells: number): CourseProp => ({ kind: "ladder", x, y, cells });
const cells = (count: number): number[] => Array.from({ length: count }, (_, index) => index);

// Appuis dans l'échelle posée en (x, y) : deux par case, dedans-dehors de profil, ou deux dedans et un dehors.
const twoPerCell = (x: number, y: number, count: number): Spot[] =>
  cells(count).flatMap((i) => hops([x + i * ladderCell.width + 7, y - 7], [x + i * ladderCell.width + 17, y + 7]));
const inAndOut = (x: number, y: number, count: number): Spot[] =>
  cells(count).flatMap((i) => hops([x + i * ladderCell.width + 12, y], [x + i * ladderCell.width + 12, y + 29]));
const threeBeats = (x: number, y: number, count: number): Spot[] =>
  cells(count).flatMap((i) => {
    const left = x + i * ladderCell.width;
    return hops([left + 7, y + 5], [left + 17, y - 5], [left + 20, y + (i % 2 === 0 ? -29 : 29)]);
  });

const P = (x: number, y: number, id = "p", label = "P") => ({ id, label, x, y });
const passTo = (id = "p") => ({ kind: "pass", with: id }) as const;
const from = (id = "p") => ({ kind: "receive", with: id }) as const;
const dribble = { kind: "dribble" } as const;

const motricity: readonly TrainingActivity[] = [
  skill(
    "motri-u10-riviere",
    "motricite",
    {
      title: "La rivière aux cerceaux",
      objective: "Enchaîner des sauts variés en gardant l’équilibre.",
      organization: "Huit cerceaux en quinconce par file de quatre joueurs.",
      instruction: "Un pied, un pied, deux pieds : traverse la rivière sans toucher l’eau.",
      observable: "Le joueur se réceptionne stable, genou fléchi.",
      rules: [
        "Un pas dans l’eau : on recommence le dernier cerceau.",
        "Plus facile : à deux pieds partout.",
        "Plus difficile : sur un seul pied à l’aller, l’autre au tour suivant.",
      ],
      coachingPoints: ["Amortir en pliant la cheville et le genou.", "Les bras aident à s’équilibrer."],
      equipment: ["8 cerceaux", "2 plots"],
      fieldSize: "Couloir 12 × 4 m",
    },
    {
      props: [
        ...row(
          "hoop",
          cells(8).map((i) => [90 + i * 31, i % 3 === 2 ? 100 : i % 3 === 0 ? 84 : 116]),
        ),
        ...row("plot", [
          [350, 84],
          [350, 116],
        ]),
      ],
      start: [44, 100],
      steps: [
        {
          caption: "Un pied, un pied, deux pieds : saute de cerceau en cerceau.",
          to: hops(...cells(4).map((i): [number, number] => [90 + i * 31, i % 3 === 2 ? 100 : i % 3 === 0 ? 84 : 116])),
          speed: 70,
        },
        {
          caption: "Réception stable à chaque saut, genou fléchi.",
          to: hops(
            ...cells(4).map((n): [number, number] => {
              const i = n + 4;
              return [90 + i * 31, i % 3 === 2 ? 100 : i % 3 === 0 ? 84 : 116];
            }),
          ),
          speed: 70,
        },
        { caption: "Sors de la rivière et franchis la porte en courant.", to: [[362, 100]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u10-carre",
    "motricite",
    {
      title: "Le carré des quatre courses",
      objective: "Courir vers l’avant, de côté et en arrière sans se tourner.",
      organization: "Un carré de 8 mètres par groupe de quatre, un cône à chaque coin.",
      instruction: "Cours devant, pas chassés, course arrière, pas chassés : tu regardes toujours du même côté.",
      observable: "Les épaules restent face au même repère pendant tout le tour.",
      rules: ["Toucher chaque cône de la main.", "Plus facile : en marchant au premier tour.", "Plus difficile : le coach annonce un changement de sens."],
      coachingPoints: ["En pas chassés, les pieds ne se croisent pas.", "En arrière, petits pas et buste légèrement penché vers l’avant."],
      equipment: ["4 cônes"],
      fieldSize: "Carré 8 × 8 m",
    },
    {
      props: row("cone", [
        [120, 40],
        [290, 40],
        [290, 170],
        [120, 170],
      ]),
      start: [60, 105],
      steps: [
        { caption: "Rejoins le premier cône.", to: [[106, 56]], speed: pace.jog },
        { caption: "Course avant, tête levée.", to: [[276, 56]], look: 0, speed: pace.sprint },
        { caption: "Pas chassés, sans croiser les pieds.", to: [[276, 156]], look: 0, speed: pace.jog },
        { caption: "Course arrière, petits pas.", to: [[134, 156]], look: 0, speed: 80 },
        { caption: "Pas chassés de l’autre côté pour fermer le carré.", to: [[134, 72]], look: 0, speed: pace.jog },
      ],
    },
  ),
  skill(
    "motri-u10-animaux",
    "motricite",
    {
      title: "Le parcours des animaux",
      objective: "Varier les appuis et les façons de se déplacer.",
      organization: "Trois zones à la suite : cerceaux, couloir de plots, ligne d’arrivée.",
      instruction: "Grenouille dans les cerceaux, crabe entre les plots, puis lièvre jusqu’à la ligne.",
      observable: "Le joueur change de déplacement sans s’arrêter.",
      rules: ["Un point par passage sans erreur.", "Plus facile : une seule zone à la fois.", "Plus difficile : inventer un quatrième animal."],
      coachingPoints: ["Grenouille : impulsion et réception à deux pieds.", "Crabe : bassin bas, regard devant soi."],
      equipment: ["4 cerceaux", "6 plots"],
      fieldSize: "Couloir 15 × 6 m",
    },
    {
      props: [
        ...row("hoop", [
          [92, 110],
          [124, 110],
          [156, 110],
          [188, 110],
        ]),
        ...row("plot", [
          [216, 48],
          [252, 48],
          [216, 132],
          [252, 132],
          [366, 40],
          [366, 76],
        ]),
      ],
      start: [44, 110],
      steps: [
        { caption: "Grenouille : bonds à deux pieds dans les cerceaux.", to: hops([92, 110], [124, 110], [156, 110], [188, 110]), speed: 75 },
        { caption: "Avance jusqu’au couloir.", to: [[234, 118]], speed: pace.jog },
        { caption: "Crabe : déplacement de côté, bassin bas.", to: [[234, 58]], look: 0, speed: 60 },
        { caption: "Lièvre : sprint jusqu’à la ligne !", to: [[362, 58]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u10-feux",
    "motricite",
    {
      title: "Accélère, freine, repars",
      objective: "Changer d’allure et s’arrêter en équilibre.",
      organization: "Trois portes de plots espacées de 5 mètres.",
      instruction: "Trottine jusqu’à la première porte, accélère, freine sur la deuxième, recule d’une porte puis sprinte.",
      observable: "Le joueur s’arrête en deux appuis, sans dépasser la porte.",
      rules: ["Porte dépassée au freinage : pas de point.", "Plus facile : sans la course arrière.", "Plus difficile : départ au signal visuel du coach."],
      coachingPoints: ["Baisser le bassin pour freiner.", "Premiers pas courts et rapides pour repartir."],
      equipment: ["8 plots"],
      fieldSize: "Couloir 18 × 4 m",
    },
    {
      props: row("plot", [
        [130, 74],
        [130, 126],
        [240, 74],
        [240, 126],
        [350, 74],
        [350, 126],
      ]),
      oneAtATime: true,
      start: [44, 100],
      steps: [
        { caption: "Trottine jusqu’à la première porte.", to: [[130, 100]], speed: pace.slow },
        { caption: "Accélère, puis freine net sur la deuxième porte.", to: [[240, 100]], speed: pace.sprint },
        { caption: "Course arrière jusqu’à la première porte.", to: [[130, 100]], look: 0, speed: 85 },
        { caption: "Repars en sprint jusqu’au bout.", to: [[358, 100]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u10-saute-conduis",
    "motricite",
    {
      title: "Saute, prends le ballon et slalome",
      objective: "Enchaîner des sauts et une conduite de balle.",
      organization: "Trois petites haies, un ballon par joueur au bout, puis quatre plots.",
      instruction: "Franchis les haies, prends le ballon et slalome jusqu’à la porte.",
      observable: "Le joueur repart balle au pied sans temps d’arrêt.",
      rules: [
        "Le ballon reste à moins d’un mètre du pied.",
        "Plus facile : haies remplacées par des lattes au sol.",
        "Plus difficile : slalom avec le pied faible.",
      ],
      coachingPoints: ["Lever les genoux, pas les talons.", "Petites touches et regard levé entre deux plots."],
      equipment: ["3 haies de 15 cm", "6 plots", "Ballons"],
      fieldSize: "Couloir 18 × 5 m",
    },
    {
      props: [
        ...row("hurdle", [
          [84, 100],
          [112, 100],
          [140, 100],
        ]),
        ...row("plot", [
          [208, 100],
          [240, 100],
          [272, 100],
          [304, 100],
          [362, 80],
          [362, 120],
        ]),
      ],
      start: [44, 100],
      steps: [
        { caption: "Franchis les trois haies, genoux hauts.", to: hops([70, 100], [98, 100], [126, 100], [156, 100]), speed: 90 },
        {
          caption: "Prends le ballon et slalome en petites touches.",
          to: [
            [184, 100],
            [208, 78],
            [240, 122],
            [272, 78],
            [304, 122],
          ],
          speed: pace.jog,
          ball: dribble,
        },
        { caption: "Accélère balle au pied dans la porte.", to: [[362, 100]], speed: pace.run, ball: dribble },
      ],
    },
  ),
  skill(
    "motri-u10-relais",
    "motricite",
    {
      title: "Slalom, demi-tour et passe",
      objective: "Changer de direction puis donner une passe précise.",
      organization: "Un slalom de quatre cônes et un passeur au bout.",
      instruction: "Slalome sans ballon, contourne le dernier cône, reçois et redonne au passeur.",
      observable: "Le joueur est orienté vers le passeur avant de recevoir.",
      rules: ["Le passeur change tous les quatre passages.", "Plus facile : contrôle libre avant de rendre.", "Plus difficile : remise en une touche."],
      coachingPoints: ["Pousser sur la jambe extérieure pour tourner.", "Montrer le pied dans lequel on veut le ballon."],
      equipment: ["4 cônes", "Ballons"],
      fieldSize: "Rectangle 15 × 8 m",
    },
    {
      props: row("cone", [
        [100, 130],
        [150, 130],
        [200, 130],
        [262, 130],
      ]),
      oneAtATime: true,
      start: [44, 130],
      helpers: [P(330, 50)],
      steps: [
        {
          caption: "Slalome en poussant sur la jambe extérieure.",
          to: [
            [76, 130],
            [100, 104],
            [150, 156],
            [200, 104],
            [236, 140],
          ],
          speed: pace.run,
        },
        {
          caption: "Contourne le dernier cône.",
          to: [
            [262, 158],
            [292, 130],
          ],
          speed: pace.jog,
        },
        { caption: "Oriente-toi et reçois la passe.", to: [[292, 112]], look: -45, speed: pace.slow, ball: from() },
        { caption: "Redonne au passeur.", to: [[292, 122]], look: -45, speed: pace.slow, ball: passTo() },
      ],
    },
  ),
  skill(
    "motri-u12-haies",
    "motricite",
    {
      title: "Haies basses et sprint",
      objective: "Gagner en fréquence d’appuis avant d’accélérer.",
      organization: "Cinq haies basses espacées d’un mètre, puis un couloir de 8 mètres.",
      instruction: "Franchis les cinq haies, un appui entre chaque, puis sprinte dans le couloir.",
      observable: "Genoux hauts et buste droit au-dessus des haies.",
      rules: [
        "Retour en marchant pour récupérer.",
        "Plus facile : deux appuis entre les haies.",
        "Plus difficile : un tour jambe gauche devant, un tour jambe droite.",
      ],
      coachingPoints: ["Attaquer le sol sous le bassin.", "Se pencher vers l’avant sur les trois premiers pas du sprint."],
      equipment: ["5 haies de 20 cm", "4 plots"],
      fieldSize: "Couloir 16 × 3 m",
    },
    {
      props: [
        ...row(
          "hurdle",
          cells(5).map((i) => [92 + i * 30, 100]),
        ),
        ...row("plot", [
          [262, 78],
          [262, 122],
          [356, 78],
          [356, 122],
        ]),
      ],
      start: [44, 100],
      steps: [
        { caption: "Un appui entre chaque haie, genoux hauts.", to: hops(...cells(6).map((i): [number, number] => [77 + i * 30, 100])), speed: 115 },
        { caption: "Sprinte dans le couloir.", to: [[364, 100]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u12-t",
    "motricite",
    {
      title: "Le T : avant, latéral, arrière",
      objective: "Enchaîner trois directions en restant face au jeu.",
      organization: "Quatre cônes en T, branches de 5 mètres.",
      instruction: "Sprinte jusqu’au centre, pas chassés à gauche puis à droite, reviens au centre et recule jusqu’au départ.",
      observable: "Le joueur reste face au jeu et change de sens en un appui.",
      rules: ["Toucher chaque cône de la main.", "Plus facile : sans chronomètre.", "Plus difficile : le coach montre le côté à attaquer en premier."],
      coachingPoints: ["Bassin bas avant chaque changement de sens.", "Pousser sur le pied extérieur."],
      equipment: ["4 cônes"],
      fieldSize: "Carré 10 × 10 m",
    },
    {
      props: row("cone", [
        [36, 105],
        [282, 105],
        [262, 34],
        [262, 176],
      ]),
      oneAtATime: true,
      start: [66, 105],
      steps: [
        { caption: "Sprinte jusqu’au cône central.", to: [[258, 105]], look: 0, speed: pace.sprint },
        { caption: "Pas chassés vers la gauche, sans croiser.", to: [[258, 52]], look: 0, speed: pace.run },
        { caption: "Repars de l’autre côté, bassin bas.", to: [[258, 158]], look: 0, speed: pace.run },
        { caption: "Reviens au centre en pas chassés.", to: [[258, 105]], look: 0, speed: pace.run },
        { caption: "Course arrière, regard vers le jeu.", to: [[120, 105]], look: 0, speed: 100 },
      ],
    },
  ),
  skill(
    "motri-u12-zigzag",
    "motricite",
    {
      title: "Zigzag, freinage et relance",
      objective: "Freiner et repartir dans une autre direction.",
      organization: "Six cônes en zigzag à 5 mètres les uns des autres.",
      instruction: "Sprinte vers chaque cône, freine, change de direction et repars aussitôt.",
      observable: "Le changement de direction se fait en un ou deux appuis.",
      rules: ["Trois passages, récupération en trottinant.", "Plus facile : angles plus ouverts.", "Plus difficile : le deuxième joueur part en poursuite."],
      coachingPoints: ["Appui extérieur solide, genou aligné avec le pied.", "Regarder le cône suivant avant de tourner."],
      equipment: ["6 cônes"],
      fieldSize: "Rectangle 20 × 8 m",
    },
    {
      props: row("cone", [
        [106, 38],
        [166, 166],
        [226, 38],
        [286, 166],
        [350, 82],
      ]),
      start: [44, 110],
      steps: [
        { caption: "Sprinte vers le premier cône, puis freine.", to: [[106, 58]], speed: pace.sprint },
        { caption: "Change de direction sur l’appui extérieur.", to: [[166, 146]], speed: pace.sprint },
        { caption: "Relance aussitôt de l’autre côté.", to: [[226, 58]], speed: pace.sprint },
        { caption: "Encore un changement, regard sur le cône suivant.", to: [[286, 146]], speed: pace.sprint },
        { caption: "Termine en pleine accélération.", to: [[350, 100]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u12-bonds",
    "motricite",
    {
      title: "Bonds, recul et sprint",
      objective: "Maîtriser la réception puis repartir dans l’autre sens.",
      organization: "Cinq cerceaux en quinconce, deux cônes derrière.",
      instruction: "Bondis d’un pied sur l’autre, bloque la dernière réception deux secondes, recule puis sprinte.",
      observable: "La dernière réception est immobile, genou au-dessus du pied.",
      rules: [
        "Six passages au maximum par joueur.",
        "Plus facile : réception à deux pieds.",
        "Plus difficile : le coach désigne le côté du sprint pendant le recul.",
      ],
      coachingPoints: ["Réception silencieuse, sur l’avant du pied.", "Pivoter vite les hanches après la course arrière."],
      equipment: ["5 cerceaux", "4 cônes"],
      fieldSize: "Rectangle 18 × 8 m",
    },
    {
      props: [
        ...row("hoop", [
          [92, 84],
          [128, 118],
          [164, 84],
          [200, 118],
          [236, 100],
        ]),
        ...row("cone", [
          [366, 40],
          [366, 72],
          [176, 160],
          [176, 188],
        ]),
      ],
      start: [44, 100],
      returnY: 212,
      steps: [
        { caption: "Bondis d’un pied sur l’autre.", to: hops([92, 84], [128, 118], [164, 84], [200, 118]), speed: 85 },
        {
          caption: "Bloque la réception : immobile deux secondes.",
          to: [
            [236, 100, "hop"],
            [237, 100],
          ],
          speed: 26,
        },
        { caption: "Course arrière en diagonale.", to: [[188, 168]], look: -55, speed: 90 },
        { caption: "Pivote et sprinte entre les cônes.", to: [[362, 56]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "motri-u12-haies-frappe",
    "motricite",
    {
      title: "Haies latérales, sprint et frappe",
      objective: "Enchaîner un effort de côté, une course et un tir.",
      organization: "Quatre petites haies à franchir de profil, un passeur et un mini-but.",
      instruction: "Franchis les haies de côté, sprinte vers l’avant, reçois la passe et frappe.",
      observable: "Le joueur retrouve son équilibre avant de frapper.",
      rules: ["Une frappe cadrée vaut un point.", "Plus facile : ballon arrêté devant le but.", "Plus difficile : frappe en une touche."],
      coachingPoints: ["Dans les haies, monter le genou le plus proche en premier.", "Pied d’appui à côté du ballon au moment de frapper."],
      equipment: ["4 haies de 20 cm", "1 mini-but", "Ballons"],
      fieldSize: "Rectangle 20 × 12 m",
    },
    {
      props: [
        ...row("flatHurdle", [
          [100, 64],
          [100, 92],
          [100, 120],
          [100, 148],
        ]),
        { kind: "miniGoal", x: 382, y: 110 },
      ],
      start: [44, 164],
      helpers: [P(250, 40)],
      steps: [
        { caption: "Franchis les haies de côté, face au jeu.", to: [[100, 164], ...hops([100, 134], [100, 106], [100, 78], [100, 48])], look: 0, speed: 95 },
        { caption: "Sprinte vers l’avant.", to: [[210, 100]], speed: pace.sprint },
        { caption: "Reçois la passe dans la course.", to: [[262, 110]], speed: pace.jog, ball: from() },
        { caption: "Frappe !", to: [[286, 110]], speed: pace.slow, ball: { kind: "shot", x: 382, y: 102 } },
      ],
    },
  ),
  skill(
    "motri-u12-poursuite",
    "motricite",
    {
      title: "Départ dos au jeu et duel de vitesse",
      objective: "Réagir, se retourner et accélérer face à un adversaire.",
      organization: "Deux couloirs côte à côte, deux portes d’arrivée.",
      instruction: "Reculez ensemble jusqu’à la ligne ; au signal, retournez-vous et sprintez jusqu’à votre porte.",
      observable: "Le joueur pivote en deux appuis et ne se redresse pas trop tôt.",
      rules: ["Un point au premier dans sa porte.", "Plus facile : départ face à la porte.", "Plus difficile : le signal devient visuel, bras levé du coach."],
      coachingPoints: ["Rester sur l’avant du pied pendant le recul.", "Premiers pas courts, bras actifs."],
      equipment: ["4 cônes", "4 plots"],
      fieldSize: "Deux couloirs 15 × 3 m",
    },
    {
      props: row("plot", [
        [150, 52],
        [150, 108],
        [150, 132],
        [150, 188],
        [356, 58],
        [356, 102],
        [356, 138],
        [356, 182],
      ]),
      start: [60, 80],
      returnY: 28,
      steps: [
        { caption: "Reculez ensemble jusqu’à la ligne.", to: [[150, 80]], look: 180, speed: 70 },
        { caption: "Au signal, pivotez et sprintez !", to: [[262, 80]], look: "front", speed: 190 },
        { caption: "Franchissez votre porte sans ralentir.", to: [[362, 80]], speed: pace.sprint },
      ],
      partner: {
        start: [60, 160],
        returnY: 212,
        steps: [
          { caption: "", to: [[150, 160]], look: 180, speed: 70 },
          { caption: "", to: [[250, 160]], look: "front", speed: 170 },
          { caption: "", to: [[362, 160]], speed: pace.sprint },
        ],
      },
    },
  ),
  skill(
    "motri-u12-circuit",
    "motricite",
    {
      title: "Circuit complet : saut, latéral, conduite, tir",
      objective: "Enchaîner toutes les qualités dans un même passage.",
      organization: "Haies, couloir latéral, ballon à prendre, slalom et mini-but.",
      instruction: "Saute les haies, décale-toi en pas chassés, prends le ballon, slalome et marque.",
      observable: "La qualité des appuis reste la même jusqu’au tir.",
      rules: ["Un départ toutes les 10 secondes.", "Plus facile : retirer le slalom.", "Plus difficile : deux équipes, le premier but compte double."],
      coachingPoints: ["Garder de petits appuis avant de prendre le ballon.", "Lever la tête avant de frapper."],
      equipment: ["3 haies de 20 cm", "6 plots", "1 mini-but", "Ballons"],
      fieldSize: "Rectangle 22 × 12 m",
    },
    {
      props: [
        ...row("hurdle", [
          [84, 150],
          [112, 150],
          [140, 150],
        ]),
        ...row("plot", [
          [176, 164],
          [176, 44],
          [226, 62],
          [260, 62],
          [294, 62],
        ]),
        { kind: "miniGoal", x: 382, y: 90 },
      ],
      start: [44, 150],
      steps: [
        { caption: "Saute les trois haies.", to: hops([70, 150], [98, 150], [126, 150], [158, 150]), speed: 100 },
        {
          caption: "Pas chassés jusqu’au ballon, face au but.",
          to: [
            [176, 142],
            [176, 64],
          ],
          look: 0,
          speed: pace.run,
        },
        {
          caption: "Slalome balle au pied.",
          to: [
            [204, 62],
            [226, 40],
            [260, 84],
            [294, 40],
            [314, 74],
          ],
          speed: pace.jog,
          ball: dribble,
        },
        { caption: "Lève la tête et frappe.", to: [[326, 84]], speed: pace.slow, ball: { kind: "shot", x: 382, y: 96 } },
      ],
    },
  ),
];

const coordination: readonly TrainingActivity[] = [
  skill(
    "coord-u10-echelle",
    "coordination",
    {
      title: "L’échelle en rythme",
      objective: "Trouver un rythme d’appuis régulier et rapide.",
      organization: "Une échelle au sol par file de quatre joueurs.",
      instruction: "Pose deux appuis dans chaque case, rapides et légers, puis accélère à la sortie.",
      observable: "Le joueur reste sur l’avant du pied, bras actifs.",
      rules: [
        "Échelle touchée : on repart en marchant.",
        "Plus facile : un seul appui par case.",
        "Plus difficile : regard levé vers le coach, qui montre un chiffre.",
      ],
      coachingPoints: ["Des appuis brefs, sans taper le sol.", "Les bras donnent le rythme."],
      equipment: ["1 échelle", "2 plots"],
      fieldSize: "Couloir 12 × 3 m",
    },
    {
      props: [
        ladder(84, 100, 8),
        ...row("plot", [
          [356, 80],
          [356, 120],
        ]),
      ],
      start: [44, 100],
      steps: [
        { caption: "Deux appuis par case, légers et rapides.", to: twoPerCell(84, 100, 4), speed: 90 },
        { caption: "Garde le même rythme jusqu’au bout.", to: twoPerCell(180, 100, 4), speed: 90 },
        { caption: "Accélère à la sortie de l’échelle.", to: [[364, 100]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "coord-u10-marelle",
    "coordination",
    {
      title: "La marelle et la passe",
      objective: "Alterner un pied et deux pieds, puis redevenir disponible.",
      organization: "Une marelle de six cerceaux et un passeur à la sortie.",
      instruction: "Un pied, deux pieds, un pied : termine la marelle, reçois et redonne le ballon.",
      observable: "Le joueur sort de la marelle équilibré et prêt à jouer.",
      rules: ["On change de pied d’appel à chaque passage.", "Plus facile : sans ballon.", "Plus difficile : remise en une touche."],
      coachingPoints: ["Écarter puis serrer les pieds sans regarder le sol.", "Fléchir avant de recevoir."],
      equipment: ["9 cerceaux", "Ballons"],
      fieldSize: "Couloir 14 × 5 m",
    },
    {
      props: row("hoop", [
        [92, 120],
        [124, 105],
        [124, 135],
        [156, 120],
        [188, 105],
        [188, 135],
        [220, 120],
      ]),
      start: [44, 120],
      helpers: [P(340, 60)],
      steps: [
        { caption: "Un pied, deux pieds, un pied.", to: hops([92, 120], [124, 120], [156, 120], [188, 120], [220, 120]), speed: 75 },
        { caption: "Sors équilibré et reçois le ballon.", to: [[278, 116]], look: -40, speed: pace.jog, ball: from() },
        { caption: "Redonne au passeur.", to: [[290, 112]], look: -40, speed: pace.slow, ball: passTo() },
      ],
    },
  ),
  skill(
    "coord-u10-dedans-dehors",
    "coordination",
    {
      title: "Dedans, dehors, je sprinte",
      objective: "Dissocier les deux pieds en se déplaçant de côté.",
      organization: "Une échelle au sol, le joueur se place de profil.",
      instruction: "De profil, un appui dedans, un appui dehors dans chaque case, puis sprinte.",
      observable: "Le buste reste de face et le rythme ne change pas.",
      rules: [
        "Un tour vers la droite, un tour vers la gauche.",
        "Plus facile : une case sur deux.",
        "Plus difficile : frapper dans les mains à chaque appui dehors.",
      ],
      coachingPoints: ["Rester bas sur les jambes.", "Déplacer le bassin, pas seulement les pieds."],
      equipment: ["1 échelle", "2 plots"],
      fieldSize: "Couloir 12 × 4 m",
    },
    {
      props: [
        ladder(92, 90, 7),
        ...row("plot", [
          [356, 98],
          [356, 138],
        ]),
      ],
      start: [48, 118],
      steps: [
        { caption: "De profil : un appui dedans, un appui dehors.", to: inAndOut(92, 90, 4), look: -90, speed: 95 },
        { caption: "Même rythme, buste toujours de face.", to: inAndOut(188, 90, 3), look: -90, speed: 95 },
        { caption: "Tourne-toi et sprinte.", to: [[364, 118]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "coord-u10-semelle",
    "coordination",
    {
      title: "Semelle, conduite et demi-tour",
      objective: "Coordonner ses appuis autour du ballon.",
      organization: "Un ballon par joueur, deux cônes à 8 mètres.",
      instruction: "Six touches de semelle sur place, conduis jusqu’au cône, fais demi-tour et reviens vite.",
      observable: "Le joueur alterne pied droit et pied gauche sans regarder le ballon en permanence.",
      rules: ["Compter les touches à voix haute.", "Plus facile : semelle en marchant.", "Plus difficile : demi-tour imposé, semelle ou extérieur."],
      coachingPoints: ["Semelle légère, sur l’avant du pied.", "Freiner avant le demi-tour, accélérer après."],
      equipment: ["2 cônes", "1 ballon par joueur"],
      fieldSize: "Couloir 12 × 4 m",
    },
    {
      props: row("cone", [
        [128, 64],
        [330, 100],
      ]),
      start: [48, 100],
      steps: [
        { caption: "Avance balle au pied.", to: [[128, 100]], speed: pace.jog, ball: dribble },
        {
          caption: "Six touches de semelle, un pied puis l’autre.",
          to: hops([124, 100], [132, 100], [124, 100], [132, 100], [124, 100], [132, 100]),
          look: 0,
          speed: 40,
          ball: dribble,
        },
        { caption: "Conduis jusqu’au cône.", to: [[306, 100]], speed: pace.jog, ball: dribble },
        {
          caption: "Demi-tour et accélération.",
          to: [
            [322, 124],
            [220, 140],
          ],
          speed: pace.run,
          ball: dribble,
        },
      ],
    },
  ),
  skill(
    "coord-u10-pas-chasses",
    "coordination",
    {
      title: "Pas chassés et remises",
      objective: "Se déplacer de côté et bien se placer pour rendre le ballon.",
      organization: "Deux cônes à 5 mètres, un passeur en face de chaque cône.",
      instruction: "En pas chassés, va d’un cône à l’autre et rends le ballon au passeur en face de toi.",
      observable: "Les pieds sont posés au moment de la remise.",
      rules: ["Quatre remises puis on change de rôle.", "Plus facile : ballon bloqué puis rendu.", "Plus difficile : remise du pied opposé au déplacement."],
      coachingPoints: ["Ne pas croiser les pieds.", "Ouvrir la hanche vers le passeur."],
      equipment: ["2 cônes", "Ballons"],
      fieldSize: "Rectangle 10 × 8 m",
    },
    {
      props: row("cone", [
        [150, 176],
        [270, 176],
      ]),
      start: [60, 140],
      helpers: [P(150, 48, "p1", "P1"), P(270, 48, "p2", "P2")],
      steps: [
        { caption: "Place-toi face au premier passeur et reçois.", to: [[150, 142]], look: -90, speed: pace.jog, ball: from("p1") },
        { caption: "Rends le ballon, pieds posés.", to: [[150, 136]], look: -90, speed: 20, ball: passTo("p1") },
        { caption: "Pas chassés jusqu’à l’autre cône.", to: [[270, 142]], look: -90, speed: pace.run },
        { caption: "Reçois du deuxième passeur.", to: [[270, 136]], look: -90, speed: 20, ball: from("p2") },
        { caption: "Rends-lui le ballon.", to: [[270, 142]], look: -90, speed: 20, ball: passTo("p2") },
      ],
    },
  ),
  skill(
    "coord-u10-miroir",
    "coordination",
    {
      title: "Le miroir",
      objective: "Réagir et reproduire les déplacements d’un partenaire.",
      organization: "Deux joueurs face à face, chacun dans son couloir.",
      instruction: "Le meneur se déplace de côté, avance et recule : son partenaire fait la même chose en miroir.",
      observable: "Le suiveur réagit vite et garde ses distances.",
      rules: [
        "Trente secondes, puis on inverse les rôles.",
        "Plus facile : déplacements lents et annoncés.",
        "Plus difficile : le meneur ajoute des feintes et des sauts.",
      ],
      coachingPoints: ["Regarder le bassin du partenaire, pas ses pieds.", "Appuis écartés, prêts à repartir."],
      equipment: ["6 plots"],
      fieldSize: "Rectangle 12 × 8 m",
    },
    {
      props: row("plot", [
        [90, 120],
        [150, 120],
        [210, 120],
        [270, 120],
        [330, 120],
      ]),
      start: [110, 70],
      returnY: 30,
      steps: [
        { caption: "Le meneur part de côté, son partenaire le suit.", to: [[250, 70]], look: 90, speed: pace.run },
        { caption: "Changement de sens !", to: [[170, 70]], look: 90, speed: pace.run },
        { caption: "Avancez vers la ligne.", to: [[170, 98]], look: 90, speed: 60 },
        { caption: "Reculez aussitôt.", to: [[170, 60]], look: 90, speed: 75 },
        {
          caption: "Sautez, puis repartez de côté.",
          to: [
            [170, 61, "hop"],
            [310, 61],
          ],
          look: 90,
          speed: pace.run,
        },
      ],
      partner: {
        start: [110, 170],
        returnY: 210,
        steps: [
          { caption: "", to: [[250, 170]], look: -90, speed: 115 },
          { caption: "", to: [[170, 170]], look: -90, speed: 115 },
          { caption: "", to: [[170, 142]], look: -90, speed: 55 },
          { caption: "", to: [[170, 180]], look: -90, speed: 70 },
          {
            caption: "",
            to: [
              [170, 179, "hop"],
              [310, 179],
            ],
            look: -90,
            speed: 115,
          },
        ],
      },
    },
  ),
  skill(
    "coord-u12-laterale",
    "coordination",
    {
      title: "Échelle latérale et remise",
      objective: "Garder un rythme d’appuis puis jouer juste.",
      organization: "Une échelle au sol et un passeur décalé à la sortie.",
      instruction: "De profil, dedans-dehors dans chaque case, puis reçois et remets le ballon au passeur.",
      observable: "Le regard se lève vers le passeur avant la sortie.",
      rules: ["Un tour de chaque côté.", "Plus facile : contrôle puis passe.", "Plus difficile : le passeur annonce le pied de remise."],
      coachingPoints: ["Appuis brefs sur l’avant du pied.", "S’arrêter en équilibre avant de jouer."],
      equipment: ["1 échelle", "Ballons"],
      fieldSize: "Rectangle 14 × 6 m",
    },
    {
      props: [ladder(88, 120, 6)],
      start: [48, 149],
      helpers: [P(336, 60)],
      steps: [
        { caption: "Dedans-dehors de profil, sur l’avant du pied.", to: inAndOut(88, 120, 6), look: -90, speed: 105 },
        { caption: "Lève les yeux et reçois le ballon.", to: [[276, 124]], look: -45, speed: pace.jog, ball: from() },
        { caption: "Remets au passeur.", to: [[286, 118]], look: -45, speed: pace.slow, ball: passTo() },
      ],
    },
  ),
  skill(
    "coord-u12-avant-arriere",
    "coordination",
    {
      title: "Échelle, course arrière et sprint",
      objective: "Changer de sens sans perdre la qualité des appuis.",
      organization: "Une échelle, un cône de recul et une porte d’arrivée.",
      instruction: "Traverse l’échelle, recule en diagonale jusqu’au cône, puis sprinte dans la porte.",
      observable: "Le joueur garde le buste vers l’avant pendant le recul.",
      rules: [
        "Récupération en marchant.",
        "Plus facile : recul en ligne droite.",
        "Plus difficile : deux portes, le coach indique laquelle au dernier moment.",
      ],
      coachingPoints: ["Petits pas rapides en reculant.", "Baisser le bassin avant de repartir."],
      equipment: ["1 échelle", "1 cône", "2 plots"],
      fieldSize: "Rectangle 16 × 8 m",
    },
    {
      props: [
        ladder(84, 70, 6),
        ...row("cone", [[164, 166]]),
        ...row("plot", [
          [360, 100],
          [360, 144],
        ]),
      ],
      start: [44, 70],
      steps: [
        { caption: "Deux appuis par case dans l’échelle.", to: twoPerCell(84, 70, 6), speed: 105 },
        { caption: "Sors et freine.", to: [[262, 74]], speed: pace.run },
        { caption: "Course arrière en diagonale jusqu’au cône.", to: [[184, 154]], look: -45, speed: 100 },
        { caption: "Sprinte dans la porte.", to: [[364, 122]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "coord-u12-trois-temps",
    "coordination",
    {
      title: "Trois temps dans l’échelle, puis conduite",
      objective: "Installer un rythme à trois appuis et le quitter balle au pied.",
      organization: "Une échelle, un ballon à la sortie, deux plots à contourner.",
      instruction: "Deux appuis dedans, un dehors, en changeant de côté, puis prends le ballon et accélère.",
      observable: "Le rythme à trois temps reste régulier d’un côté à l’autre.",
      rules: ["Compter « un, deux, trois » à voix haute.", "Plus facile : en marchant.", "Plus difficile : sortie du côté annoncé par le coach."],
      coachingPoints: ["Pousser sur l’appui extérieur pour changer de côté.", "Première touche de balle devant soi."],
      equipment: ["1 échelle", "2 plots", "Ballons"],
      fieldSize: "Rectangle 16 × 6 m",
    },
    {
      props: [
        ladder(84, 100, 6),
        ...row("plot", [
          [284, 100],
          [326, 100],
        ]),
      ],
      start: [44, 100],
      steps: [
        { caption: "Deux dedans, un dehors, d’un côté puis de l’autre.", to: threeBeats(84, 100, 6), look: 0, speed: 120 },
        {
          caption: "Prends le ballon et contourne les plots.",
          to: [
            [250, 104],
            [284, 78],
            [326, 122],
          ],
          speed: pace.jog,
          ball: dribble,
        },
        { caption: "Accélère balle au pied.", to: [[364, 90]], speed: pace.run, ball: dribble },
      ],
    },
  ),
  skill(
    "coord-u12-une-deux",
    "coordination",
    {
      title: "Échelle, une-deux et accélération",
      objective: "Enchaîner des appuis rapides avec une combinaison.",
      organization: "Une échelle, un ballon à la sortie et un passeur en appui.",
      instruction: "Traverse l’échelle, prends le ballon, joue le une-deux avec le passeur et accélère dans l’espace.",
      observable: "Le joueur repart dès que la passe est donnée.",
      rules: [
        "Le passeur remet en une touche.",
        "Plus facile : le passeur contrôle avant de remettre.",
        "Plus difficile : terminer par une conduite du pied faible.",
      ],
      coachingPoints: ["Passe appuyée dans le bon pied.", "Changer de rythme après la passe."],
      equipment: ["1 échelle", "2 plots", "Ballons"],
      fieldSize: "Rectangle 18 × 8 m",
    },
    {
      props: [
        ladder(78, 130, 5),
        ...row("plot", [
          [366, 112],
          [366, 152],
        ]),
      ],
      start: [42, 130],
      helpers: [P(262, 50)],
      steps: [
        { caption: "Deux appuis par case.", to: twoPerCell(78, 130, 5), speed: 110 },
        { caption: "Prends le ballon à la sortie.", to: [[224, 130]], speed: pace.jog, ball: dribble },
        { caption: "Donne au passeur et démarre.", to: [[254, 130]], speed: pace.jog, ball: passTo() },
        { caption: "Reçois la remise dans la course.", to: [[312, 130]], speed: pace.run, ball: from() },
        { caption: "Accélère dans la porte.", to: [[364, 132]], speed: pace.sprint, ball: dribble },
      ],
    },
  ),
  skill(
    "coord-u12-etoile",
    "coordination",
    {
      title: "L’étoile des appuis",
      objective: "Réagir et changer de déplacement dans toutes les directions.",
      organization: "Un plot central et quatre cônes autour, à 4 mètres.",
      instruction: "Pars du centre : sprint devant, retour en arrière, pas chassés à droite, puis à gauche.",
      observable: "Le joueur revient au centre en équilibre avant de repartir.",
      rules: [
        "Vingt secondes d’effort, quarante secondes de repos.",
        "Plus facile : ordre des cônes fixé.",
        "Plus difficile : le coach annonce une couleur à chaque retour au centre.",
      ],
      coachingPoints: ["Toujours face au jeu.", "Un petit sursaut au centre pour repartir vite."],
      equipment: ["4 cônes de couleur", "1 plot"],
      fieldSize: "Carré 10 × 10 m",
    },
    {
      props: [
        ...row("cone", [
          [324, 105],
          [206, 32],
          [206, 178],
          [110, 82],
        ]),
        ...row("plot", [[206, 105]]),
      ],
      oneAtATime: true,
      start: [60, 105],
      steps: [
        {
          caption: "Rejoins le centre, appuis écartés.",
          to: [
            [198, 105],
            [206, 104, "hop"],
          ],
          look: 0,
          speed: pace.run,
        },
        { caption: "Sprint devant.", to: [[306, 105]], look: 0, speed: pace.sprint },
        { caption: "Retour en course arrière.", to: [[206, 105]], look: 0, speed: 105 },
        {
          caption: "Pas chassés à droite et retour.",
          to: [
            [206, 162],
            [206, 105],
          ],
          look: 0,
          speed: pace.run,
        },
        {
          caption: "Pas chassés à gauche et retour.",
          to: [
            [206, 50],
            [206, 105],
          ],
          look: 0,
          speed: pace.run,
        },
        { caption: "Termine par un sprint.", to: [[340, 140]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "coord-u12-orientation",
    "coordination",
    {
      title: "Contrôle orienté, demi-tour et passe",
      objective: "Coordonner la prise de balle et le changement de direction.",
      organization: "Deux passeurs opposés et une porte de plots au milieu.",
      instruction: "Reçois du premier passeur, tourne-toi dans la porte et donne au second, puis change d’appuis pour repartir.",
      observable: "Le premier contrôle emmène déjà le ballon vers le second passeur.",
      rules: [
        "Trois touches au maximum.",
        "Plus facile : touches libres.",
        "Plus difficile : regarder derrière soi avant de recevoir et annoncer le chiffre montré.",
      ],
      coachingPoints: ["Prendre l’information avant le ballon.", "Ouvrir la hanche au contrôle."],
      equipment: ["2 plots", "Ballons"],
      fieldSize: "Rectangle 16 × 8 m",
    },
    {
      props: row("plot", [
        [196, 84],
        [196, 140],
      ]),
      start: [100, 160],
      helpers: [P(60, 60, "p1", "P1"), P(344, 60, "p2", "P2")],
      steps: [
        { caption: "Décroche en pas chassés vers la porte.", to: [[168, 122]], look: 180, speed: pace.run },
        { caption: "Reçois du premier passeur.", to: [[174, 114]], look: 200, speed: pace.slow, ball: from("p1") },
        {
          caption: "Contrôle orienté et demi-tour dans la porte.",
          to: [
            [196, 112],
            [238, 106],
          ],
          look: "front",
          speed: pace.jog,
          ball: dribble,
        },
        { caption: "Donne au second passeur.", to: [[258, 100]], look: -25, speed: pace.slow, ball: passTo("p2") },
        { caption: "Accélère dans l’espace libre.", to: [[330, 150]], speed: pace.sprint },
      ],
    },
  ),
  skill(
    "coord-u12-final",
    "coordination",
    {
      title: "Échelle, une-deux et frappe",
      objective: "Garder sa coordination jusqu’au geste final.",
      organization: "Une échelle, une haie, un passeur et un mini-but.",
      instruction: "Échelle, saut par-dessus la haie, une-deux avec le passeur et frappe.",
      observable: "Le joueur ajuste ses derniers appuis avant de frapper.",
      rules: [
        "Un but en une touche vaut deux points.",
        "Plus facile : sans la haie.",
        "Plus difficile : départ en même temps qu’un adversaire sur un second atelier.",
      ],
      coachingPoints: ["Petits appuis d’ajustement avant le ballon.", "Buste au-dessus du ballon à la frappe."],
      equipment: ["1 échelle", "1 haie de 20 cm", "1 mini-but", "Ballons"],
      fieldSize: "Rectangle 20 × 10 m",
    },
    {
      props: [ladder(76, 130, 4), ...row("hurdle", [[194, 130]]), { kind: "miniGoal", x: 382, y: 118 }],
      start: [42, 130],
      helpers: [P(270, 46)],
      steps: [
        { caption: "Deux appuis par case, puis saute la haie.", to: [...twoPerCell(76, 130, 4), [180, 130], [210, 130, "hop"]], speed: 110 },
        { caption: "Prends le ballon.", to: [[232, 130]], speed: pace.jog, ball: dribble },
        { caption: "Donne au passeur et démarre.", to: [[258, 128]], speed: pace.jog, ball: passTo() },
        { caption: "Reçois la remise dans la course.", to: [[302, 124]], speed: pace.run, ball: from() },
        { caption: "Frappe !", to: [[318, 122]], speed: pace.slow, ball: { kind: "shot", x: 382, y: 126 } },
      ],
    },
  ),
];

export const skillActivities: readonly TrainingActivity[] = [...motricity, ...coordination];
