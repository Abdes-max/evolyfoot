import { programBandOf, programBandOfSession, programSessionPlan, isActivityForBand, type ProgramBand } from "./season-program";
import { skillActivities, type SkillFocus } from "./skill-activities";
import { findTrainingActivity, type TrainingActivity, type TrainingBlockKind, type TrainingSession } from "./training-session";

// Durée réglable d'une séance et routine de motricité ou de coordination placée au début.
export const sessionDurations = [60, 75, 90, 105, 120] as const;
export const minimumSessionMinutes = 60;
export const maximumSessionMinutes = 120;
export const sessionDurationError = `La séance doit durer entre ${minimumSessionMinutes} et ${maximumSessionMinutes} minutes.`;

export type RoutineFocus = SkillFocus | "both";
export const routineFocuses: readonly RoutineFocus[] = ["motricite", "coordination", "both"];
export const routineFocusLabels: Readonly<Record<RoutineFocus, string>> = { motricite: "Motricité", coordination: "Coordination", both: "Les deux" };
export const routineDurations = [5, 10, 15] as const;
// Le même exercice revient deux semaines de suite, pour progresser, puis on passe au suivant.
export const routineWeeksPerExercise = 2;

export interface SessionRoutine {
  readonly focus: RoutineFocus;
  readonly minutes: number;
}

export function isSessionDuration(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value % 5 === 0 && value >= minimumSessionMinutes && value <= maximumSessionMinutes;
}

export function isSessionRoutine(value: unknown): value is SessionRoutine {
  const routine = value as Partial<SessionRoutine> | null;
  return (
    typeof routine === "object" &&
    routine !== null &&
    routineFocuses.includes(routine.focus as RoutineFocus) &&
    (routineDurations as readonly unknown[]).includes(routine.minutes)
  );
}

export function skillActivitiesFor(focus: SkillFocus, band: ProgramBand): TrainingActivity[] {
  return skillActivities.filter((activity) => activity.skill === focus && isActivityForBand(activity.id, band));
}

export interface PlannedBlock {
  readonly activityId: string;
  readonly durationMinutes: number;
}

// Exercices de la routine pour une semaine et un créneau. « Les deux » partage le temps, ou alterne d'une semaine à
// l'autre quand il n'y a que 5 minutes.
export function routineBlocks(routine: SessionRoutine, band: ProgramBand, week: number, slot: number): PlannedBlock[] {
  const period = Math.floor((week - 1) / routineWeeksPerExercise);
  const pick = (focus: SkillFocus, minutes: number): PlannedBlock => {
    const pool = skillActivitiesFor(focus, band);
    return { activityId: pool[(period + slot * 3) % pool.length]!.id, durationMinutes: minutes };
  };
  if (routine.focus !== "both") return [pick(routine.focus, routine.minutes)];
  if (routine.minutes < 10) return [pick(week % 2 === 1 ? "motricite" : "coordination", routine.minutes)];
  return [pick("motricite", routine.minutes - 5), pick("coordination", 5)];
}

type BlockRole = TrainingBlockKind | "skill";
const longestWork = 30;

// Ajuste une liste de blocs à une durée. Plus long : le dernier jeu puis les autres situations s'allongent. Plus court :
// on raccourcit l'échauffement et le dernier jeu, puis on retire une situation plutôt que de tout réduire à 5 minutes.
// La motricité et la coordination gardent leur durée.
export function fitBlocks<Block extends { readonly durationMinutes: number }>(
  blocks: readonly Block[],
  target: number,
  roleOf: (block: Block) => BlockRole,
): Block[] {
  const result = blocks.map((block) => ({ ...block }));
  const total = () => result.reduce((sum, block) => sum + block.durationMinutes, 0);
  const isWork = (block: Block) => roleOf(block) === "main" || roleOf(block) === "game";
  const isWarmUp = (block: Block) => roleOf(block) === "welcome" || roleOf(block) === "activation";
  const hasSkill = result.some((block) => roleOf(block) === "skill");
  const change = (index: number, minutes: number) => {
    result[index] = { ...result[index]!, durationMinutes: result[index]!.durationMinutes + minutes };
  };
  const shorten = (index: number, floor: number) => {
    while (index >= 0 && total() > target && result[index]!.durationMinutes - 5 >= floor) change(index, -5);
  };

  if (total() > target) {
    result.forEach((block, index) => {
      if (isWarmUp(block)) shorten(index, hasSkill ? 5 : 10);
    });
    shorten(
      result.reduce((last, block, index) => (isWork(block) ? index : last), -1),
      15,
    );
    while (total() > target) {
      const work = result.map((block, index) => ({ block, index })).filter(({ block }) => isWork(block));
      // La dernière situation avant le jeu final part en premier.
      const removable = work.length > 2 ? work[work.length - 2] : undefined;
      if (removable) {
        result.splice(removable.index, 1);
        continue;
      }
      const longest = result.reduce((best, block, index) => (block.durationMinutes > result[best]!.durationMinutes ? index : best), 0);
      if (result[longest]!.durationMinutes <= 5) break;
      change(longest, -5);
    }
  }
  while (total() + 5 <= target) {
    const work = result.map((block, index) => ({ block, index })).filter(({ block }) => isWork(block));
    const pool = work.length > 0 ? work : result.map((block, index) => ({ block, index }));
    if (pool.length === 0) break;
    const last = pool[pool.length - 1]!;
    const others = pool.slice(0, -1);
    const shortest = others.reduce<(typeof pool)[number] | undefined>(
      (best, item) => (!best || item.block.durationMinutes < best.block.durationMinutes ? item : best),
      undefined,
    );
    // Le jeu final garde au moins 5 minutes d'avance sur les autres situations.
    const useLast = !shortest || (last.block.durationMinutes < longestWork && last.block.durationMinutes <= shortest.block.durationMinutes + 5);
    change((useLast ? last : shortest).index, 5);
  }
  return result;
}

const roleOfActivity = (activity: TrainingActivity | undefined): BlockRole => (activity?.skill ? "skill" : (activity?.kind ?? "main"));

export interface SeasonSessionBlock extends PlannedBlock {
  // Rang de la situation dans la séance type, `null` pour un exercice de la routine.
  readonly situation: number | null;
}

// Blocs d'une séance type avec les choix du coach : exercices remplacés, durée et routine. Sans durée ni routine, la
// séance type est reprise telle quelle.
export function seasonSessionBlocks(input: {
  readonly sessionNumber: number;
  readonly week: number;
  readonly slot: number;
  readonly activityIds?: readonly string[];
  readonly durationMinutes?: number;
  readonly routine?: SessionRoutine | null;
}): SeasonSessionBlock[] {
  const plan = programSessionPlan(input.sessionNumber);
  if (!plan) return [];
  const program: SeasonSessionBlock[] = plan.blocks.map((block, index) => ({
    ...block,
    activityId: input.activityIds?.[index] ?? block.activityId,
    situation: index,
  }));
  const total = program.reduce((sum, block) => sum + block.durationMinutes, 0);
  const routine = input.routine ? routineBlocks(input.routine, programBandOfSession(input.sessionNumber), input.week, input.slot) : [];
  if (routine.length === 0 && input.durationMinutes === undefined) return program;
  return fitBlocks([...routine.map((block) => ({ ...block, situation: null })), ...program], input.durationMinutes ?? total, (block) =>
    roleOfActivity(findTrainingActivity(block.activityId)),
  );
}

// Réglage d'un créneau appliqué à une séance déjà préparée : la motricité et la coordination déjà présentes laissent la
// place à la nouvelle routine.
export function applyScheduleToBlocks<Block extends PlannedBlock & { readonly id: string }>(
  blocks: readonly Block[],
  setting: { readonly durationMinutes?: number; readonly routine?: SessionRoutine | null },
  position: { readonly band: ProgramBand; readonly week: number; readonly slot: number },
): Array<PlannedBlock & { id: string }> {
  const total = blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  const kept = setting.routine === undefined ? blocks : blocks.filter((block) => !findTrainingActivity(block.activityId)?.skill);
  const routine = setting.routine ? routineBlocks(setting.routine, position.band, position.week, position.slot) : [];
  return fitBlocks(
    [
      ...routine.map((block, index) => ({ ...block, id: `routine-${position.week}-${position.slot}-${index + 1}` })),
      ...kept.map(({ id, activityId, durationMinutes }) => ({ id, activityId, durationMinutes })),
    ],
    setting.durationMinutes ?? total,
    (block) => roleOfActivity(findTrainingActivity(block.activityId)),
  );
}

// --- Modifications d'une séance ouverte ---

export function setSessionDuration(session: TrainingSession, minutes: number): TrainingSession {
  return { ...session, blocks: fitBlocks(session.blocks, minutes, (block) => roleOfActivity(block.activity)) };
}

// Ajoute un exercice en tête de séance sans changer la durée totale.
export function addSkillBlock(session: TrainingSession, activity: TrainingActivity, minutes = 10): TrainingSession {
  const total = session.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  let rank = 1;
  while (session.blocks.some((block) => block.id === `motricite-${rank}`)) rank += 1;
  const first = session.blocks.findIndex((block) => !block.activity.skill);
  const position = first < 0 ? session.blocks.length : first;
  const blocks = [...session.blocks];
  blocks.splice(position, 0, { id: `motricite-${rank}`, activity, durationMinutes: minutes });
  return setSessionDuration({ ...session, blocks }, Math.max(minimumSessionMinutes, total));
}

// Retire un exercice de motricité ou de coordination : son temps revient au reste de la séance.
export function removeSkillBlock(session: TrainingSession, blockId: string): TrainingSession {
  const total = session.blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
  const blocks = session.blocks.filter((block) => block.id !== blockId || !block.activity.skill);
  return blocks.length === session.blocks.length || blocks.length === 0 ? session : setSessionDuration({ ...session, blocks }, total);
}

export function sessionSkillActivities(session: Pick<TrainingSession, "ageGroup">, focus: SkillFocus): TrainingActivity[] {
  return skillActivitiesFor(focus, programBandOf(session.ageGroup));
}
