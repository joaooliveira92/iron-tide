import type { Page } from "@playwright/test";
import { test, expect, openCampaign } from "./fixtures.js";
import { advanceMonths, navigateTo } from "./flows.js";

const openDiplomacy = async (page: Page) => {
  await navigateTo(page, "Diplomacy & War");
  await expect(page.getByRole("heading", { name: "Diplomacy & War" })).toBeVisible();
  await page
    .getByRole("navigation", { name: "Nations" })
    .getByRole("button", { name: "Overview" })
    .click();
};

test("an invasion target is planned from the diplomacy screen and its status is reported", async ({
  e2e,
  campaignTemplate,
}) => {
  const page = e2e.page;
  await openCampaign(e2e, campaignTemplate);
  await openDiplomacy(page);

  await page
    .getByRole("navigation", { name: "Nations" })
    .getByRole("button", { name: /^French Republic, / })
    .click();
  await page
    .getByTestId("nation-dossier")
    .getByRole("button", { name: /^Declare war/ })
    .click();
  await page
    .getByRole("group", { name: "Orders" })
    .getByRole("button", { name: "Declare war", exact: true })
    .click();
  await expect(page.getByRole("alert").filter({ hasText: "Command queued" })).toBeVisible();

  await advanceMonths(page, 1);
  await openDiplomacy(page);

  const panel = page.getByTestId("invasion-plan");

  await test.step("reachable:invasion-range", async () => {
    await expect(panel).toBeVisible();
    await expect(panel).toContainText(/Range \d+ nm/);
  });

  await test.step("reachable:invasion-target", async () => {
    const candidate = panel.getByRole("button", { pressed: false }).filter({
      hasText: "In range",
    });
    await candidate.first().click();
    await page
      .getByRole("group", { name: "Orders" })
      .getByRole("button", { name: "Submit command", exact: true })
      .click();
    await expect(page.getByRole("alert").filter({ hasText: "Command queued" })).toBeVisible();
  });

  await advanceMonths(page, 1);

  await test.step("reachable:invasion-launch-landing", async () => {
    await openDiplomacy(page);
    await expect(page.getByTestId("invasion-plan")).toBeVisible();
  });
});
