import { test, expect, openCampaign } from "./fixtures.js";
import { advanceMonths, navigateTo } from "./flows.js";

test("the submarine warfare policy is drafted from the diplomacy overview, queued, and in force after the month advances", async ({
  e2e,
  campaignTemplate,
}) => {
  const page = e2e.page;
  await openCampaign(e2e, campaignTemplate);

  await test.step("reachable:submarine-policy", async () => {
    await navigateTo(page, "Diplomacy & War");
    const panel = page.getByTestId("submarine-policy");
    await expect(panel.getByRole("button", { name: "Prize rules" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(panel).toContainText("may gain one tension");

    await panel.getByRole("button", { name: "Unrestricted warfare" }).click();
    await page
      .getByRole("group", { name: "Orders" })
      .getByRole("button", { name: "Submit command", exact: true })
      .click();
    await expect(page.getByRole("alert").filter({ hasText: "Command queued" })).toBeVisible();

    await advanceMonths(page, 1);
    await navigateTo(page, "Diplomacy & War");
    const unrestricted = page
      .getByTestId("submarine-policy")
      .getByRole("button", { name: "Unrestricted warfare" });
    await expect(unrestricted).toHaveAttribute("aria-pressed", "true");
    await expect(unrestricted).toContainText("In force");
  });
});
