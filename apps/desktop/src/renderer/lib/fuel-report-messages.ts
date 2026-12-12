export const FUEL_REPORT_MESSAGES = {
  "fleet.condition.FuelShortage": "Fuel shortage",
  "fleet.fuel.cancelled":
    "Move cancelled for {fleet}: its ships ran short of fuel and stayed in port.",
  "reports.fuel.title": "Fuel shortage",
  "reports.fuel.line":
    "In {month} fuel ran short for {affected} of your ships after {warMonths} months at war (nation rate {percent}%).",
  "reports.fuel.blockaded": "The blockade raised the base rate before the cap.",
  "reports.fuel.ship": "{ship} could not sail.",
  "reports.fuel.cancelled.one": "One fleet move was cancelled.",
  "reports.fuel.cancelled.many": "{n} fleet moves were cancelled.",
  "reports.fuel.explain.summary": "How the rate was worked out",
  "reports.fuel.explain.war_duration":
    "Base {baseBp} bp plus {perWarMonthBp} bp for each of {warMonths} war months",
  "reports.fuel.explain.blockade": "Blockade multiplier {multiplierBp} bp of 10000",
  "reports.fuel.explain.cap": "Capped at {maxNationBp} bp",
  "reports.fuel.explain.ship": "{ship}: {result} bp chance (size share, mixed plants scaled)",
} as const;
