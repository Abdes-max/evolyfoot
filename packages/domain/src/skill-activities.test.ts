import { describe, expect, it } from "vitest";
import { ballFrame, buildDiagramAnimation, diagramTargets, stepFootprints, stepPose, targetGeometry } from "./diagram-animation";
import { skillActivities } from "./skill-activities";
import { skillActivitiesFor } from "./session-routine";

describe("exercices de motricité et de coordination", () => {
  it("propose au moins six exercices par famille et par catégorie", () => {
    for (const focus of ["motricite", "coordination"] as const) {
      for (const band of ["u10u11", "u12u13"] as const) expect(skillActivitiesFor(focus, band).length).toBeGreaterThanOrEqual(6);
    }
  });

  it("montre chaque joueur du départ au replacement, sans disparition ni saut d’image", () => {
    for (const activity of skillActivities) {
      const steps = buildDiagramAnimation(activity, activity.id);
      for (const token of activity.diagram.tokens) {
        steps.forEach((step, index) => {
          const next = steps[(index + 1) % steps.length]!;
          const end = stepPose(step, token.id, 1);
          const start = stepPose(next, token.id, 0);
          expect(Math.hypot(end.x - start.x, end.y - start.y), `${activity.id} ${token.id} étape ${index + 1}`).toBeLessThan(0.01);
        });
      }
      const first = activity.diagram.tokens[0]!;
      expect(stepPose(steps[0]!, "a1", 0), activity.id).toMatchObject({ x: first.x, y: first.y });
      expect(steps.at(-1)!.caption).toMatch(/replace-toi au départ/);
    }
  });

  it("garde les joueurs sur le terrain et sans superposition", () => {
    for (const activity of skillActivities) {
      for (const [index, step] of buildDiagramAnimation(activity, activity.id).entries()) {
        for (let i = 0; i <= 40; i += 1) {
          const poses = activity.diagram.tokens.map((token) => stepPose(step, token.id, i / 40));
          for (const pose of poses) {
            expect(pose.x >= 17 && pose.x <= 383 && pose.y >= 17 && pose.y <= 223, `${activity.id} étape ${index + 1}`).toBe(true);
          }
          for (let a = 0; a < poses.length; a += 1)
            for (let b = a + 1; b < poses.length; b += 1)
              expect(Math.hypot(poses[a]!.x - poses[b]!.x, poses[a]!.y - poses[b]!.y), `${activity.id} étape ${index + 1} à ${i / 40}`).toBeGreaterThan(20);
        }
      }
    }
  });

  it("anime les appuis, le ballon et le matériel dans le cadre", () => {
    const hopping = skillActivities.filter((activity) => buildDiagramAnimation(activity, "x").some((step) => stepFootprints(step, 0.9).length > 0));
    const withBall = skillActivities.filter((activity) => buildDiagramAnimation(activity, "x").some((step) => step.balls.length > 0));
    expect(hopping.length).toBeGreaterThan(12);
    expect(withBall.length).toBeGreaterThanOrEqual(12);
    for (const activity of skillActivities) {
      for (const step of buildDiagramAnimation(activity, "x")) {
        for (const ball of step.balls) expect(Number.isFinite(ballFrame(ball, (id) => stepPose(step, id, 0.5), 0.5).ball.x), activity.id).toBe(true);
      }
      for (const target of diagramTargets(activity)) {
        for (const point of Object.values(targetGeometry(target)))
          expect(point.x >= 4 && point.x <= 396 && point.y >= 4 && point.y <= 236, activity.id).toBe(true);
      }
    }
  });

  it("donne une variante plus facile et une plus difficile à chaque exercice", () => {
    for (const activity of skillActivities) {
      expect(
        activity.rules.some((rule) => rule.startsWith("Plus facile")),
        activity.id,
      ).toBe(true);
      expect(
        activity.rules.some((rule) => rule.startsWith("Plus difficile")),
        activity.id,
      ).toBe(true);
    }
  });
});
