import { EventSchema, list } from "@bluewave/content-authoring";

const provenance = {
  sourceStatus: "BALANCE_TARGET",
  confidence: "LOW",
  kind: "balance_adjustment",
  sources: [],
  note: "PROVISIONAL: the rival naval budget ratio, the treasury multiple, weight, cooldown and every delta are Bluewave tuning placeholders (#589). The manual (pp.13 and 61) describes the pressure but gives no numbers; retune from the generated balance report.",
} as const;

export default list(EventSchema, [
  {
    id: "navy_league_agitation",
    titleKey: "event.navy_league_agitation.title",
    bodyKey: "event.navy_league_agitation.body",
    gates: {
      nationIds: ["uk"],
      navalPressure: { rivalBudgetBp: 6_000 },
    },
    weightBp: 150,
    cooldownMonths: 60,
    once: false,
    defaultAnswerId: "defend_the_estimates",
    answers: [
      {
        id: "announce_a_building_programme",
        stance: "hawk",
        labelKey: "event.navy_league_agitation.answer.announce_a_building_programme",
        effects: {
          budgetBp: 600,
          unrest: 0,
          prestige: { kind: "FIXED_GAIN", amount: 1, reasonCode: "NAVY_LEAGUE_ANSWERED" },
          tension: { counterpart: "highest_tension_rival", delta: 1 },
        },
      },
      {
        id: "defend_the_estimates",
        stance: "dove",
        labelKey: "event.navy_league_agitation.answer.defend_the_estimates",
        effects: {
          budgetBp: -150,
          unrest: 0,
          prestige: { kind: "FIXED_LOSS", amount: 1, reasonCode: "NAVY_LEAGUE_DEFIED" },
        },
      },
      {
        id: "promise_a_review",
        stance: "neutral",
        labelKey: "event.navy_league_agitation.answer.promise_a_review",
        effects: { budgetBp: 200, unrest: 0 },
      },
    ],
    provenance,
  },
  {
    id: "kaiser_surplus_funds",
    titleKey: "event.kaiser_surplus_funds.title",
    bodyKey: "event.kaiser_surplus_funds.body",
    gates: {
      nationIds: ["germany"],
      treasurySurplus: { minMonthsOfIncome: 24 },
    },
    weightBp: 120,
    cooldownMonths: 60,
    once: false,
    defaultAnswerId: "divide_the_surplus",
    answers: [
      {
        id: "offer_a_fleet_programme",
        stance: "hawk",
        labelKey: "event.kaiser_surplus_funds.answer.offer_a_fleet_programme",
        effects: {
          budgetBp: 500,
          unrest: 0,
          prestige: { kind: "FIXED_GAIN", amount: 1, reasonCode: "SURPLUS_FLEET_PROGRAMME" },
          tension: { counterpart: "highest_tension_rival", delta: 1 },
        },
      },
      {
        id: "surrender_it_to_the_treasury",
        stance: "dove",
        labelKey: "event.kaiser_surplus_funds.answer.surrender_it_to_the_treasury",
        effects: {
          budgetBp: -250,
          unrest: 0,
          prestige: { kind: "FIXED_LOSS", amount: 1, reasonCode: "SURPLUS_SURRENDERED" },
        },
      },
      {
        id: "divide_the_surplus",
        stance: "neutral",
        labelKey: "event.kaiser_surplus_funds.answer.divide_the_surplus",
        effects: { budgetBp: 0, unrest: 0 },
      },
    ],
    provenance,
  },
]);
