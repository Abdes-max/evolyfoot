import { describe, expect, it } from "vitest";
import { programSessions } from "./program-sessions";
import { programSessionsU12 } from "./program-sessions-u12";
import { programSessionPlan } from "./season-program";
import {
  addSkillBlock,
  applyScheduleToBlocks,
  removeSkillBlock,
  routineBlocks,
  seasonSessionBlocks,
  sessionDurations,
  setSessionDuration,
  skillActivitiesFor,
} from "./session-routine";
import { findTrainingActivity, generateTrainingSession, getSessionDuration } from "./training-session";

const total = (blocks: ReadonlyArray<{ durationMinutes: number }>) => blocks.reduce((sum, block) => sum + block.durationMinutes, 0);
const week = { week: 1, phase: "Découvrir", theme: "Conserver le ballon", intention: "", observable: "" } as const;

describe("durée et routine d’une séance", () => {
  it("laisse la séance type intacte sans réglage", () => {
    const plan = programSessionPlan(3)!;
    expect(seasonSessionBlocks({ sessionNumber: 3, week: 2, slot: 0 }).map(({ activityId, durationMinutes }) => ({ activityId, durationMinutes }))).toEqual(
      plan.blocks,
    );
  });

  it("tient la durée demandée pour toutes les séances de la saison, avec ou sans routine", () => {
    for (const session of [...programSessions, ...programSessionsU12]) {
      for (const durationMinutes of sessionDurations) {
        for (const routine of [null, { focus: "motricite", minutes: 5 }, { focus: "coordination", minutes: 10 }, { focus: "both", minutes: 15 }] as const) {
          const blocks = seasonSessionBlocks({ sessionNumber: session.number, week: 5, slot: 1, durationMinutes, routine });
          expect(total(blocks), `${session.number} ${durationMinutes}`).toBe(durationMinutes);
          expect(blocks.every((block) => block.durationMinutes >= 5)).toBe(true);
          expect(blocks.filter((block) => block.situation === null)).toHaveLength(routine ? (routine.focus === "both" ? 2 : 1) : 0);
          expect(blocks.filter((block) => block.situation !== null).length).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("garde le même exercice deux semaines, puis passe au suivant", () => {
    const at = (weekNumber: number, slot = 0) => routineBlocks({ focus: "coordination", minutes: 10 }, "u10u11", weekNumber, slot)[0]!.activityId;
    expect(at(1)).toBe(at(2));
    expect(at(3)).not.toBe(at(2));
    expect(at(1, 1)).not.toBe(at(1));
    expect(findTrainingActivity(routineBlocks({ focus: "motricite", minutes: 10 }, "u12u13", 1, 0)[0]!.activityId)?.category).toBe("U12-U13");
  });

  it("ajoute, garde puis retire un exercice sans changer la durée totale", () => {
    const session = generateTrainingSession(week, "U11", 14, 0);
    const activity = skillActivitiesFor("motricite", "u10u11")[0]!;
    const added = addSkillBlock(session, activity);
    expect(added.blocks[0]!.activity.id).toBe(activity.id);
    expect(getSessionDuration(added)).toBe(getSessionDuration(session));
    const longer = setSessionDuration(added, 120);
    expect(getSessionDuration(longer)).toBe(120);
    expect(longer.blocks[0]!.durationMinutes).toBe(10);
    const removed = removeSkillBlock(longer, longer.blocks[0]!.id);
    expect(removed.blocks.some((block) => block.activity.skill)).toBe(false);
    expect(getSessionDuration(removed)).toBe(120);
  });

  it("remplace l’ancienne routine d’une séance déjà préparée", () => {
    const blocks = seasonSessionBlocks({ sessionNumber: 3, week: 2, slot: 0, routine: { focus: "motricite", minutes: 10 } }).map((block, index) => ({
      ...block,
      id: `b${index}`,
    }));
    const next = applyScheduleToBlocks(blocks, { durationMinutes: 90, routine: { focus: "coordination", minutes: 5 } }, { band: "u10u11", week: 2, slot: 0 });
    expect(total(next)).toBe(90);
    expect(next.filter((block) => findTrainingActivity(block.activityId)?.skill).map((block) => findTrainingActivity(block.activityId)?.skill)).toEqual([
      "coordination",
    ]);
  });
});
