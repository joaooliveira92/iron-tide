import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { SUBMARINE_POLICY_BRIEFS } from "../submarine-policy-presentation.js";
import { SubmarinePolicyPanel } from "./SubmarinePolicyPanel.js";

afterEach(cleanup);

const option = (name: RegExp) => screen.getByRole("button", { name });

describe("SubmarinePolicyPanel", () => {
  it("shows the current policy with each option's tension cost explained", () => {
    render(
      <SubmarinePolicyPanel current="PRIZE_RULES" drafted={null} busy={false} onSelect={vi.fn()} />,
    );
    const panel = screen.getByTestId("submarine-policy");
    expect(panel.textContent).toContain("Submarine warfare policy");
    expect(option(/Prize rules/).getAttribute("aria-pressed")).toBe("true");
    expect(panel.textContent).toContain(SUBMARINE_POLICY_BRIEFS.UNRESTRICTED.tensionCost);
    expect(panel.textContent).toContain(SUBMARINE_POLICY_BRIEFS.PRIZE_RULES.tensionCost);
  });

  it("drafts an order when another policy is chosen", () => {
    const onSelect = vi.fn();
    render(
      <SubmarinePolicyPanel
        current="PRIZE_RULES"
        drafted={null}
        busy={false}
        onSelect={onSelect}
      />,
    );
    fireEvent.click(option(/Unrestricted warfare/));
    expect(onSelect).toHaveBeenCalledWith("UNRESTRICTED");
  });

  it("marks a drafted policy as the pending choice and lets the current one be re-chosen", () => {
    const onSelect = vi.fn();
    render(
      <SubmarinePolicyPanel
        current="PRIZE_RULES"
        drafted="UNRESTRICTED"
        busy={false}
        onSelect={onSelect}
      />,
    );
    expect(option(/Unrestricted warfare/).getAttribute("aria-pressed")).toBe("true");
    expect(option(/Prize rules/).getAttribute("aria-pressed")).toBe("false");
    expect(option(/^Prize rules\s*In force$/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Unrestricted warfare\s*In force/ })).toBeNull();
    fireEvent.click(option(/Prize rules/));
    expect(onSelect).toHaveBeenCalledWith("PRIZE_RULES");
  });

  it("disables the options while a command is being submitted", () => {
    render(<SubmarinePolicyPanel current="PRIZE_RULES" drafted={null} busy onSelect={vi.fn()} />);
    expect(option(/Fleet support/).hasAttribute("disabled")).toBe(true);
  });
});
