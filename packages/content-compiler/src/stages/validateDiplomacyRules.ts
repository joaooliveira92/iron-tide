import {
  decodeFleetMoraleRules,
  decodeFuelShortageRules,
  decodeInvasionRules,
  decodePeaceBehaviourRules,
  decodeTensionDriftRules,
  decodeTradeProtectionRules,
  decodeWarDeclarationRules,
  decodeUnrestRules,
} from "@bluewave/content-schema";
import type { DiagnosticCollector } from "@bluewave/diagnostics";
import { validateBaseGrowthRules } from "./validateBaseGrowthRules.js";
import { validateColonyIncomeRules } from "./validateColonyIncomeRules.js";
import { validateResearchReturnsRules } from "./validateResearchReturnsRules.js";

function validateTensionDriftRules(
  rulesets: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["tensionDrift"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "TENSION_DRIFT_RULES_AMBIGUOUS",
      `More than one ruleset carries a tensionDrift section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["tensionDrift"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodeTensionDriftRules(record["tensionDrift"]);
    if (decoded.ok) continue;
    collector.addError(
      "TENSION_DRIFT_RULES_INVALID",
      `Ruleset '${rulesetId}' tensionDrift section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every tensionDrift value in ruleset '${rulesetId}', or remove the section to leave drift dormant`,
      },
    );
  }
}

function validateFleetMoraleRules(
  rulesets: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["fleetMorale"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "FLEET_MORALE_RULES_AMBIGUOUS",
      `More than one ruleset carries a fleetMorale section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["fleetMorale"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodeFleetMoraleRules(record["fleetMorale"]);
    if (decoded.ok) continue;
    collector.addError(
      "FLEET_MORALE_RULES_INVALID",
      `Ruleset '${rulesetId}' fleetMorale section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every fleetMorale value in ruleset '${rulesetId}', or remove the section to leave fleet morale dormant`,
      },
    );
  }
}

function validateFuelShortageRules(
  rulesets: readonly unknown[],
  nations: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["fuelShortage"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "FUEL_SHORTAGE_RULES_AMBIGUOUS",
      `More than one ruleset carries a fuelShortage section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  const nationIds = new Set(
    nations.map((nation) => String((nation as Record<string, unknown>)["id"])),
  );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["fuelShortage"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodeFuelShortageRules(record["fuelShortage"]);
    if (!decoded.ok) {
      collector.addError(
        "FUEL_SHORTAGE_RULES_INVALID",
        `Ruleset '${rulesetId}' fuelShortage section is invalid at '${decoded.field}': ${decoded.message}`,
        {
          stage: "validate",
          entityId: rulesetId,
          remediation: `Author every fuelShortage value in ruleset '${rulesetId}', or remove the section to leave fuel shortage dormant`,
        },
      );
      continue;
    }
    for (const nationId of decoded.value.oilAccessNationIds)
      if (!nationIds.has(nationId))
        collector.addError(
          "FUEL_SHORTAGE_RULES_UNKNOWN_NATION",
          `Ruleset '${rulesetId}' fuelShortage.oilAccessNationIds names unknown nation '${nationId}'`,
          { stage: "validate", entityId: rulesetId },
        );
  }
}

function validateTradeProtectionRules(
  rulesets: readonly unknown[],
  technologyIds: ReadonlySet<string>,
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["tradeProtection"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "TRADE_PROTECTION_RULES_AMBIGUOUS",
      `More than one ruleset carries a tradeProtection section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of carriers) {
    const record = ruleset as Record<string, unknown>;
    const rulesetId = String(record["id"]);
    const decoded = decodeTradeProtectionRules(record["tradeProtection"]);
    if (decoded.ok) {
      if (!decoded.value.raiderHullTypes.includes(decoded.value.amcHullType))
        collector.addError(
          "TRADE_PROTECTION_AMC_NOT_RAIDER",
          `Ruleset '${rulesetId}' tradeProtection amcHullType '${decoded.value.amcHullType}' is not listed in raiderHullTypes, so its speed floor would never apply`,
          {
            stage: "validate",
            entityId: rulesetId,
            remediation: `Add '${decoded.value.amcHullType}' to raiderHullTypes in ruleset '${rulesetId}', or author a different amcHullType`,
          },
        );
      const qShipTechId = decoded.value.submarineThreat?.qShipTechId;
      if (qShipTechId !== undefined && !technologyIds.has(qShipTechId))
        collector.addError(
          "TRADE_PROTECTION_QSHIP_TECH_UNKNOWN",
          `Ruleset '${rulesetId}' tradeProtection submarineThreat qShipTechId '${qShipTechId}' is not a technology in the catalogue, so Q-ships could never unlock`,
          {
            stage: "validate",
            entityId: rulesetId,
            remediation: `Add technology '${qShipTechId}' or author an existing technology id as qShipTechId in ruleset '${rulesetId}'`,
          },
        );
      continue;
    }
    collector.addError(
      "TRADE_PROTECTION_RULES_INVALID",
      `Ruleset '${rulesetId}' tradeProtection section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every tradeProtection value in ruleset '${rulesetId}', or remove the section to leave trade protection dormant`,
      },
    );
  }
}

function validatePeaceBehaviourRules(
  rulesets: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["peaceBehaviour"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "PEACE_BEHAVIOUR_RULES_AMBIGUOUS",
      `More than one ruleset carries a peaceBehaviour section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["peaceBehaviour"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodePeaceBehaviourRules(record["peaceBehaviour"]);
    if (decoded.ok) continue;
    collector.addError(
      "PEACE_BEHAVIOUR_RULES_INVALID",
      `Ruleset '${rulesetId}' peaceBehaviour section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every peaceBehaviour value in ruleset '${rulesetId}', or remove the section to leave AI peace dormant`,
      },
    );
  }
}

function validateWarDeclarationRules(
  rulesets: readonly unknown[],
  collector: DiagnosticCollector,
): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["warDeclaration"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "WAR_DECLARATION_RULES_AMBIGUOUS",
      `More than one ruleset carries a warDeclaration section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of rulesets) {
    const record = ruleset as Record<string, unknown>;
    if (record["warDeclaration"] === undefined) continue;
    const rulesetId = String(record["id"]);
    const decoded = decodeWarDeclarationRules(record["warDeclaration"]);
    if (decoded.ok) continue;
    collector.addError(
      "WAR_DECLARATION_RULES_INVALID",
      `Ruleset '${rulesetId}' warDeclaration section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every warDeclaration value in ruleset '${rulesetId}', or remove the section to leave AI war declaration dormant`,
      },
    );
  }
}

function validateInvasionRules(rulesets: readonly unknown[], collector: DiagnosticCollector): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["invasion"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "INVASION_RULES_AMBIGUOUS",
      `More than one ruleset carries an invasion section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of carriers) {
    const record = ruleset as Record<string, unknown>;
    const rulesetId = String(record["id"]);
    const decoded = decodeInvasionRules(record["invasion"]);
    if (decoded.ok) continue;
    collector.addError(
      "INVASION_RULES_INVALID",
      `Ruleset '${rulesetId}' invasion section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every invasion value in ruleset '${rulesetId}', or remove the section to leave invasion range dormant`,
      },
    );
  }
}

export function validateDiplomacyRules(
  validated: {
    readonly rulesets?: readonly unknown[] | undefined;
    readonly countries?: readonly unknown[] | undefined;
    readonly technologies?: readonly unknown[] | undefined;
  },
  collector: DiagnosticCollector,
): void {
  const rulesets = validated.rulesets ?? [];
  const nations = validated.countries ?? [];
  const technologyIds = new Set(
    (validated.technologies ?? []).map((technology) =>
      String((technology as Record<string, unknown>)["id"]),
    ),
  );
  validateBaseGrowthRules(rulesets, nations, collector);
  validateResearchReturnsRules(rulesets, collector);
  validateColonyIncomeRules(rulesets, collector);
  validateTensionDriftRules(rulesets, collector);
  validatePeaceBehaviourRules(rulesets, collector);
  validateWarDeclarationRules(rulesets, collector);
  validateInvasionRules(rulesets, collector);
  validateFleetMoraleRules(rulesets, collector);
  validateFuelShortageRules(rulesets, nations, collector);
  validateTradeProtectionRules(rulesets, technologyIds, collector);
  validateUnrestRules(rulesets, collector);
}

function validateUnrestRules(rulesets: readonly unknown[], collector: DiagnosticCollector): void {
  const carriers = rulesets.filter(
    (ruleset) => (ruleset as Record<string, unknown>)["unrest"] !== undefined,
  );
  if (carriers.length > 1)
    collector.addError(
      "UNREST_RULES_AMBIGUOUS",
      `More than one ruleset carries an unrest section (${carriers.map((r) => String((r as Record<string, unknown>)["id"])).join(", ")}); exactly one may`,
      { stage: "validate" },
    );
  for (const ruleset of carriers) {
    const record = ruleset as Record<string, unknown>;
    const rulesetId = String(record["id"]);
    const decoded = decodeUnrestRules(record["unrest"]);
    if (decoded.ok) {
      if (decoded.value.strikeThreshold > decoded.value.revolutionThreshold)
        collector.addError(
          "UNREST_RULES_INVALID",
          `Ruleset '${rulesetId}' unrest strikeThreshold must not exceed revolutionThreshold`,
          { stage: "validate", entityId: rulesetId },
        );
      continue;
    }
    collector.addError(
      "UNREST_RULES_INVALID",
      `Ruleset '${rulesetId}' unrest section is invalid at '${decoded.field}': ${decoded.message}`,
      {
        stage: "validate",
        entityId: rulesetId,
        remediation: `Author every unrest value in ruleset '${rulesetId}', or remove the section to leave unrest consequences dormant`,
      },
    );
  }
}
