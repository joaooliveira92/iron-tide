import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { StrategicMapInvasionView } from "@bluewave/campaign-engine";
import { InvasionPlanPanel } from "./InvasionPlanPanel.js";

afterEach(cleanup);

const VIEW: StrategicMapInvasionView = {
  warId: "war_a",
  rangeNm: 900,
  modifiers: [],
  selectedAreaId: "area_b",
  candidates: [
    { areaId: "area_b", distanceKm: 100, withinRange: true, protectedHome: false },
    { areaId: "area_c", distanceKm: 9000, withinRange: false, protectedHome: false },
    { areaId: "area_h", distanceKm: 50, withinRange: true, protectedHome: true },
  ],
  lastResult: {
    warId: "war_a",
    invaderId: "n1",
    defenderId: "n2",
    areaId: "area_b",
    month: "1880-07",
    outcome: "REPULSED",
    marginBp: 2000,
    probabilityBp: 1700,
  },
};

describe("InvasionPlanPanel", () => {
  it("renders nothing without wars", () => {
    const { container } = render(
      <InvasionPlanPanel
        invasions={[]}
        areaLabel={(id) => id}
        draftedAreaId={null}
        busy={false}
        onSelect={vi.fn()}
      />,
    );
    expect(container.textContent).toBe("");
  });

  it("shows range, last result and gates unreachable or protected candidates", () => {
    const onSelect = vi.fn();
    render(
      <InvasionPlanPanel
        invasions={[VIEW]}
        areaLabel={(id) => id}
        draftedAreaId={null}
        busy={false}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByText("Range 900 nm")).toBeTruthy();
    expect(screen.getByTestId("invasion-last-result").textContent).toContain("repulsed");
    expect((screen.getByText("area_c").closest("button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByText("area_h").closest("button") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText("Cancel invasion of area_b"));
    expect(onSelect).toHaveBeenCalledWith("war_a", null);
  });
});
