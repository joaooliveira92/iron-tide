import { UNREST_ECONOMY_MESSAGES } from "./unrest-economy-messages.js";

export const TREASURY_REPORT_MESSAGES = {
  ...UNREST_ECONOMY_MESSAGES,
  "reports.report_treasury.summary": "Treasury closed at {value}",
  "reports.report_treasury.opening": "Opening treasury",
  "reports.report_treasury.revenue": "Naval appropriation",
  "reports.report_treasury.colonyIncome": "Colony and possession income",
  "reports.report_treasury.construction": "Construction",
  "reports.report_treasury.preservation": "Preservation",
  "reports.report_treasury.maintenance": "Fleet maintenance",
  "reports.report_treasury.obligation": "Obligations",
  "reports.report_treasury.research": "Research",
  "reports.report_treasury.other": "Other movements",
} as const;
