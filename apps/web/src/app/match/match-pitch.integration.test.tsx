import { formationSlots } from "@evolyfoot/domain";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MatchPitch } from "./match-pitch";

const slots = formationSlots(8);
const keeper = { slotId: slots[0]!.id, playerId: "p1", playerName: "Lina Morel" };

describe("terrain débloqué", () => {
  it("déplace un joueur seulement une fois les positions débloquées, puis le replace", () => {
    const onLineupMove = vi.fn();
    const props = { captainPlayerId: null, onLineupMove, onSlotAssign: vi.fn(), slots };
    const { rerender } = render(<MatchPitch {...props} lineup={[keeper]} />);

    expect(screen.queryByRole("button", { name: "Replacer selon la formation" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: /Lina Morel/ }), { key: "ArrowUp" });
    expect(onLineupMove).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Débloquer les positions" }));
    fireEvent.keyDown(screen.getByRole("button", { name: /Lina Morel/ }), { key: "ArrowUp" });
    expect(screen.getByRole("button", { name: "Replacer selon la formation" })).toBeDisabled();
    const moved = [{ ...keeper, x: slots[0]!.x, y: slots[0]!.y - 6 }];
    expect(onLineupMove).toHaveBeenLastCalledWith(moved);

    rerender(<MatchPitch {...props} lineup={moved} />);
    fireEvent.click(screen.getByRole("button", { name: "Replacer selon la formation" }));
    expect(onLineupMove).toHaveBeenLastCalledWith([keeper]);
  });

  it("ne propose pas de débloquer en lecture seule ou sans joueur placé", () => {
    const { rerender } = render(<MatchPitch captainPlayerId={null} lineup={[keeper]} slots={slots} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<MatchPitch captainPlayerId={null} lineup={[]} onLineupMove={vi.fn()} onSlotAssign={vi.fn()} slots={slots} />);
    expect(screen.queryByRole("button", { name: "Débloquer les positions" })).toBeNull();
  });

  it("écrit toujours le prénom sous la pastille, même en lecture seule", () => {
    render(<MatchPitch captainPlayerId={null} lineup={[keeper]} slots={slots} />);
    expect(screen.getByText("Lina")).toBeInTheDocument();
  });
});
