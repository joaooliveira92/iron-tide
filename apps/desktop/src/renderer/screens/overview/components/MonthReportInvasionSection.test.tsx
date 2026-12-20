/* @vitest-environment jsdom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { MonthReportInvasionSection } from "./MonthReportInvasionSection.js";

afterEach(cleanup);

describe("MonthReportInvasionSection", () => {
  it("lists the outcome with the margin and launch odds", () => {
    render(
      <MonthReportInvasionSection
        invasions={[
          {
            warId: "war_a",
            invaderId: "gbr",
            defenderId: "fra",
            areaId: "area_x",
            outcome: "LANDED",
            marginBp: 2500,
            probabilityBp: 1800,
          },
        ]}
      />,
    );
    const text = screen.getByTestId("month-report-invasion").textContent ?? "";
    expect(text).toContain("troops landed");
    expect(text).toContain("margin 25%");
    expect(text).toContain("odds 18%");
  });
});
