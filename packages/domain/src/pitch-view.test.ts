import { describe, expect, it } from "vitest";
import { formationSlots, pitchSize } from "./match";
import { diagramTurf, pitchView, projectPitch, unprojectPitch } from "./pitch-view";

describe("terrain en perspective", () => {
  it("garde le sens du terrain et resserre le fond", () => {
    const [far, near] = [projectPitch({ x: 0, y: 0 }), projectPitch({ x: 0, y: pitchSize.height })];
    expect(far.y).toBeLessThan(near.y);
    expect(far.x).toBeGreaterThan(near.x);
    expect(projectPitch({ x: 150, y: 90 }).x).toBe(pitchView.width / 2);
  });

  it("retrouve la place exacte d'un joueur sous le doigt", () => {
    for (const slot of formationSlots(11)) {
      const back = unprojectPitch(projectPitch(slot));
      expect(back.x).toBeCloseTo(slot.x, 6);
      expect(back.y).toBeCloseTo(slot.y, 6);
    }
  });
});

describe("pelouse d'un schéma", () => {
  it("couvre le cadre d'un damier d'une case sur deux", () => {
    const { frame, tiles } = diagramTurf({ width: 368, height: 224 });
    expect(frame).toEqual({ x: 4, y: 4, width: 360, height: 216, rx: 3 });
    expect(tiles.match(/M/g)).toHaveLength(30);
    expect(tiles.startsWith("M4 4h36v36h-36Z")).toBe(true);
  });
});
