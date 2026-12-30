import type { DiagramArrow, DiagramToken, TacticalDiagram } from "./training-session";

// Parcours de motricité ou de coordination : matériel posé au sol et trajet de chaque joueur, étape par étape. Un trajet
// est toujours une boucle : le joueur part, fait l'exercice, revient par l'extérieur et se replace au départ.
export interface CoursePoint {
  readonly x: number;
  readonly y: number;
  // Appui ou saut : le joueur quitte le sol pour arriver sur ce point.
  readonly hop?: boolean;
}

export type CourseProp =
  | { readonly kind: "hoop" | "hurdle" | "cone" | "plot" | "miniGoal"; readonly x: number; readonly y: number }
  // Haie posée dans le sens de la course de gauche à droite : on la franchit de côté, vers le haut ou le bas du schéma.
  | { readonly kind: "flatHurdle"; readonly x: number; readonly y: number }
  | { readonly kind: "ladder"; readonly x: number; readonly y: number; readonly cells: number };

export type CourseBall =
  | { readonly kind: "dribble" }
  | { readonly kind: "pass" | "receive"; readonly with: string }
  | { readonly kind: "shot"; readonly x: number; readonly y: number };

export interface CourseLeg {
  readonly caption: string;
  // Premier point compris.
  readonly path: readonly CoursePoint[];
  // Orientation du corps : dans le sens de la course, dos à la course, ou angle fixe en degrés (0 = vers la droite).
  readonly look: "front" | "back" | number;
  // Allure, en unités du schéma par seconde.
  readonly speed: number;
  readonly ball?: CourseBall;
}

export interface CourseTrack {
  readonly tokenId: string;
  readonly legs: readonly CourseLeg[];
}

export interface SkillCourse {
  readonly props: readonly CourseProp[];
  readonly tracks: readonly CourseTrack[];
}

export const pace = { slow: 55, jog: 95, run: 125, sprint: 210 } as const;
export const ladderCell = { width: 24, height: 32 } as const;
const minimumHopSeconds = 0.24;

export type Spot = readonly [x: number, y: number] | readonly [x: number, y: number, hop: "hop"];

export interface CourseStep {
  readonly caption: string;
  readonly to: readonly Spot[];
  readonly look?: CourseLeg["look"];
  readonly speed?: number;
  readonly ball?: CourseBall;
}

export interface CourseInput {
  readonly props: readonly CourseProp[];
  readonly start: readonly [number, number];
  readonly steps: readonly CourseStep[];
  // Partenaires fixes (passeurs).
  readonly helpers?: ReadonlyArray<{ readonly id: string; readonly label: string; readonly x: number; readonly y: number }>;
  // Partenaire avec son propre trajet, au même rythme (miroir, poursuite) ; sinon deux joueurs se suivent sur le parcours.
  readonly partner?: { readonly start: readonly [number, number]; readonly steps: readonly CourseStep[]; readonly returnY?: number };
  // Le parcours repasse au même endroit : le deuxième joueur attend son tour à côté du départ.
  readonly oneAtATime?: boolean;
  // Couloir de retour (par défaut, en bas du terrain).
  readonly returnY?: number;
}

const returnCaption = "Reviens en trottinant par l’extérieur et replace-toi au départ.";
const defaultReturnY = 210;

function toPoint(spot: Spot): CoursePoint {
  return spot[2] ? { x: spot[0], y: spot[1], hop: true } : { x: spot[0], y: spot[1] };
}

function legsOf(start: readonly [number, number], steps: readonly CourseStep[], returnY: number): CourseLeg[] {
  let at: CoursePoint = { x: start[0], y: start[1] };
  const legs = steps.map((step): CourseLeg => {
    const path = [at, ...step.to.map(toPoint)];
    at = { x: path[path.length - 1]!.x, y: path[path.length - 1]!.y };
    return { caption: step.caption, path, look: step.look ?? "front", speed: step.speed ?? pace.run, ...(step.ball ? { ball: step.ball } : {}) };
  });
  const back: CoursePoint[] = [at, { x: at.x, y: returnY }, { x: start[0], y: returnY }, { x: start[0], y: start[1] }];
  return [...legs, { caption: returnCaption, path: back, look: "front", speed: pace.run }];
}

// Flèches du schéma fixe : les déplacements francs, sans les appuis ni le retour.
function arrowsOf(legs: readonly CourseLeg[]): DiagramArrow[] {
  return legs.slice(0, -1).flatMap((leg) =>
    leg.path.slice(1).flatMap((to, index) => {
      const from = leg.path[index]!;
      const length = Math.hypot(to.x - from.x, to.y - from.y);
      if (to.hop || length < 34) return [];
      const ux = (to.x - from.x) / length;
      const uy = (to.y - from.y) / length;
      return [{ x1: from.x + ux * 14, y1: from.y + uy * 14, x2: to.x - ux * 8, y2: to.y - uy * 8 }];
    }),
  );
}

export function buildCourse(input: CourseInput): TacticalDiagram {
  const legs = legsOf(input.start, input.steps, input.returnY ?? defaultReturnY);
  const token = (id: string, label: string, x: number, y: number): DiagramToken => ({ id, label, x, y, role: "attacker" });
  const tracks: CourseTrack[] = [{ tokenId: "a1", legs }];
  const tokens = [token("a1", "1", input.start[0], input.start[1])];
  if (input.partner) {
    tracks.push({ tokenId: "a2", legs: legsOf(input.partner.start, input.partner.steps, input.partner.returnY ?? input.returnY ?? defaultReturnY) });
    tokens.push(token("a2", "2", input.partner.start[0], input.partner.start[1]));
  } else if (input.oneAtATime) {
    tokens.push(token("a2", "2", input.start[0], input.start[1] - 34));
  } else {
    // Le deuxième joueur est à la moitié de sa boucle quand le premier s'élance.
    const offset = Math.ceil(legs.length / 2);
    tracks.push({ tokenId: "a2", legs: [...legs.slice(offset), ...legs.slice(0, offset)] });
    tokens.push(token("a2", "2", input.start[0], input.start[1] + ((input.returnY ?? defaultReturnY) > input.start[1] ? 32 : -32)));
  }
  for (const helper of input.helpers ?? []) tokens.push(token(helper.id, helper.label, helper.x, helper.y));
  return {
    width: 400,
    height: 240,
    zones: [{ x: 14, y: 14, width: 372, height: 212 }],
    tokens,
    arrows: arrowsOf(legs),
    course: { props: input.props, tracks },
  };
}

// --- Matériel dessiné, commun au web, à l'appli et au PDF ---

export type CourseShape =
  | { readonly kind: "line"; readonly x1: number; readonly y1: number; readonly x2: number; readonly y2: number; readonly tone: "ladder" | "hurdle" }
  | { readonly kind: "ring"; readonly x: number; readonly y: number; readonly r: number };

export const courseColors = { ladder: "#ffd23f", hurdle: "#ff9d4d", ring: "#ffd23f", footprint: "#d9ff5c" } as const;

export function courseShapes(course: SkillCourse | undefined): CourseShape[] {
  return (course?.props ?? []).flatMap((prop): CourseShape[] => {
    if (prop.kind === "hoop") return [{ kind: "ring", x: prop.x, y: prop.y, r: 13 }];
    if (prop.kind === "hurdle") return [{ kind: "line", x1: prop.x, y1: prop.y - 17, x2: prop.x, y2: prop.y + 17, tone: "hurdle" }];
    if (prop.kind === "flatHurdle") return [{ kind: "line", x1: prop.x - 17, y1: prop.y, x2: prop.x + 17, y2: prop.y, tone: "hurdle" }];
    if (prop.kind !== "ladder") return [];
    const top = prop.y - ladderCell.height / 2;
    const bottom = prop.y + ladderCell.height / 2;
    const right = prop.x + prop.cells * ladderCell.width;
    const line = (x1: number, y1: number, x2: number, y2: number): CourseShape => ({ kind: "line", x1, y1, x2, y2, tone: "ladder" });
    return [
      line(prop.x, top, right, top),
      line(prop.x, bottom, right, bottom),
      ...Array.from({ length: prop.cells + 1 }, (_, i) => line(prop.x + i * ladderCell.width, top, prop.x + i * ladderCell.width, bottom)),
    ];
  });
}

// --- Position d'un joueur à un instant ---

function segmentSeconds(leg: CourseLeg, index: number): number {
  const from = leg.path[index]!;
  const to = leg.path[index + 1]!;
  const seconds = Math.hypot(to.x - from.x, to.y - from.y) / leg.speed;
  return to.hop ? Math.max(minimumHopSeconds, seconds) : seconds;
}

export function legSeconds(leg: CourseLeg): number {
  return leg.path.slice(1).reduce((sum, _, index) => sum + segmentSeconds(leg, index), 0);
}

export interface TokenPose {
  readonly x: number;
  readonly y: number;
  // Hauteur du saut, de 0 (au sol) à 1.
  readonly lift: number;
  // Orientation du corps en degrés, `null` si elle n'est pas dessinée.
  readonly look: number | null;
}

// Pose après `elapsed` secondes ; arrivé au bout de l'étape, le joueur attend sur place.
export function legPose(leg: CourseLeg, elapsed: number): TokenPose & { readonly segment: number } {
  let left = elapsed;
  const last = leg.path.length - 2;
  for (let segment = 0; segment <= last; segment += 1) {
    const seconds = segmentSeconds(leg, segment);
    if (left < seconds || segment === last) {
      const from = leg.path[segment]!;
      const to = leg.path[segment + 1]!;
      const ratio = seconds === 0 ? 1 : Math.min(1, left / seconds);
      const heading = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
      return {
        x: from.x + (to.x - from.x) * ratio,
        y: from.y + (to.y - from.y) * ratio,
        lift: to.hop ? Math.sin(ratio * Math.PI) : 0,
        look: typeof leg.look === "number" ? leg.look : leg.look === "back" ? heading + 180 : heading,
        segment: ratio >= 1 ? segment + 1 : segment,
      };
    }
    left -= seconds;
  }
  const only = leg.path[0]!;
  return { x: only.x, y: only.y, lift: 0, look: null, segment: 0 };
}
