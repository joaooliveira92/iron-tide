# Reachability report

Generated from `scripts/data/reachability-ledger.json` by `node scripts/verify-reachability-ledger.mjs --write`; do not edit.

| Status | Rows |
| --- | --- |
| reachable | 51 |
| dormant-by-decision | 18 |
| internal | 18 |

## Reachable

| Row | Player verb | Screen | Evidence |
| --- | --- | --- | --- |
| set-research-priority | Set a research priority for a technology field | `screens/research/ResearchScreen.tsx` | `apps/desktop/src/renderer/screens/research/ResearchScreen.test.tsx` |
| move-fleet | Order a fleet or chosen ships along a sea route | `screens/strategic-map/StrategicMapScreen.tsx` | `apps/desktop/src/renderer/screens/strategic-map/StrategicMapScreen.test.tsx` |
| assign-station | Post ships to a named station | `screens/fleet/station/FleetStationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/station/useStationAssignment.test.tsx` |
| set-ship-readiness | Set a ship to active, reserve or mothballed | `screens/fleet/station/FleetStationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/station/useStationAssignment.test.tsx` |
| fund-special-training | Fund up to two special-training subjects | `screens/fleet/training/FleetTrainingSection.tsx` | `apps/desktop/src/renderer/screens/fleet/training/FleetTrainingView.test.tsx` |
| hold-fleet-exercise | Hold the annual fleet exercise with chosen ships | `screens/fleet/exercise/FleetExerciseSection.tsx` | `apps/desktop/src/renderer/screens/fleet/exercise/FleetExerciseView.test.tsx` |
| organise-divisions | Create, change and dissolve divisions and pick flagships | `screens/fleet/organization/FleetOrganizationSection.tsx` | `apps/desktop/src/main/commands/divisionCommands.test.ts` |
| assign-delivered-ship | Assign a newly delivered ship to a division from the turn report | `screens/fleet/organization/FleetOrganizationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/FleetScreen.render.test.tsx` |
| set-budget-allocation | Set the budget allocation across spending categories | `screens/treasury/TreasuryScreen.tsx` | `apps/desktop/src/renderer/screens/treasury/components/BudgetPolicyPanel.test.tsx` |
| submit-design | Design and submit a ship | `components/design-workspace/panels/SubmitPanel.tsx` | `apps/desktop/src/renderer/components/design-workspace/panels/SubmitPanel.test.tsx` |
| revise-project | Revise a ship project that is already ordered | `components/design-workspace/panels/RevisionPanel.tsx` | `apps/desktop/src/renderer/screens/shipbuilding/ShipDesignRevision.test.tsx` |
| start-rebuild | Rebuild or convert an existing ship | `screens/construction/components/RebuildShipDialog.tsx` | `apps/desktop/src/renderer/screens/construction/ConstructionScreen.rebuild.test.tsx` |
| order-construction | Order, replace, cancel or batch-build ships and read the project queue | `screens/construction/ConstructionScreen.tsx` | `apps/desktop/src/renderer/screens/construction/hooks/useConstructionScreen.test.tsx` |
| halt-or-resume-construction | Halt or resume a construction project | `screens/construction/ConstructionScreen.tsx` | `apps/desktop/src/main/commands/constructionStatusCommands.test.ts` |
| accelerate-construction | Accelerate a construction project at a premium | `screens/construction/ConstructionScreen.tsx` | `apps/desktop/src/main/commands/constructionStatusCommands.test.ts` |
| authorize-dock-expansion | Authorize a dock expansion | `screens/construction/ConstructionScreen.tsx` | `apps/desktop/src/renderer/screens/construction/hooks/useConstructionScreen.test.tsx` |
| order-foreign-construction | Preview and place a ship order with a foreign builder | `screens/construction/order/OrderDialog.tsx` | `apps/desktop/src/renderer/screens/construction/ConstructionScreen.order.test.tsx` |
| cancel-construction-project | Cancel a construction project; work done is forfeited and nothing is refunded | `screens/construction/ConstructionScreen.tsx` | `apps/desktop/src/main/commands/constructionStatusCommands.test.ts` |
| declare-war | Declare war on a nation | `screens/diplomacy/DiplomacyScreen.tsx` | `apps/desktop/src/renderer/screens/diplomacy/DiplomacyScreen.test.tsx` |
| accept-peace | Accept peace | `screens/diplomacy/DiplomacyScreen.tsx` | `apps/desktop/src/renderer/screens/diplomacy/DiplomacyScreen.test.tsx` |
| form-or-break-alliance | Form or break an alliance | `screens/diplomacy/DiplomacyScreen.tsx` | `apps/desktop/src/renderer/screens/diplomacy/DiplomacyScreen.test.tsx` |
| form-or-break-non-aggression-pact | Form or break a non-aggression pact | `screens/diplomacy/DiplomacyScreen.tsx` | `apps/desktop/src/renderer/screens/diplomacy/DiplomacyScreen.test.tsx` |
| declare-blockade | Declare a blockade of a nation in an area | `screens/diplomacy/DiplomacyScreen.tsx` | `apps/desktop/src/renderer/screens/diplomacy/DiplomacyScreen.test.tsx` |
| advance-month | Advance the campaign month and answer interruptions | `shell/App.tsx` | `apps/desktop/src/renderer/shell/useCampaignShell.test.ts` |
| fight-or-decline-battle | Accept or decline a battle offer, then fight with stance, speed, course orders | `screens/battle/PlayerBattleScreen.tsx` | `apps/desktop/src/renderer/shell/App.test.tsx` |
| answer-event-dilemma | Answer a monthly event dilemma, weighing each answer's effects | `shell/interruptions/DecisionDialog.tsx` | `apps/desktop/src/main/commands/resolveTurnEvents.test.ts` |
| assign-or-relieve-officer | Assign or relieve an officer | `screens/fleet/organization/FleetOrganizationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/organization/FleetOrganizationView.test.tsx` |
| prestige | See and act on national prestige | `shell/status-strip/cards/PrestigeCard.tsx` | `apps/desktop/src/renderer/shell/PrestigeCardEvent.test.tsx` |
| presence-shortfall-prestige | Lose prestige for an uncovered station | `shell/status-strip/cards/PrestigeCard.tsx` | `apps/desktop/src/renderer/shell/PrestigePresenceShortfall.test.tsx` |
| presence-queued-order-warning | Be warned that a queued order leaves a station short | `screens/fleet/components/PresenceWarnings.tsx` | `apps/desktop/src/renderer/screens/fleet/components/PresenceWarnings.test.tsx` |
| fleet-morale | See fleet morale fall | `shell/status-strip/panels/NationPanel.tsx` | `apps/desktop/src/renderer/shell/StatusStrip.test.tsx` |
| fuel-shortage | See a fuel shortage and the moves it cancelled | `screens/fleet/station/FleetStationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/station/FleetStationView.test.tsx` |
| trade-duty | Assign trade or raider duty | `screens/fleet/trade/FleetTradeSection.tsx` | `apps/desktop/src/renderer/screens/fleet/trade/FleetTradeView.test.tsx` |
| submarine-policy | Set submarine warfare policy | `screens/diplomacy/components/SubmarinePolicyPanel.tsx` | `apps/desktop/src/main/commands/diplomacySubmarinePolicy.test.ts` |
| invasion-target | Select or cancel an invasion target within range | `screens/diplomacy/components/InvasionPlanPanel.tsx` | `apps/desktop/src/main/commands/diplomacyInvasion.test.ts` |
| invasion-range | See how far an invasion can reach and what changes it | `screens/diplomacy/components/InvasionPlanPanel.tsx` | `apps/desktop/src/renderer/screens/diplomacy/components/InvasionPlanPanel.test.tsx` |
| invasion-launch-landing | Watch the navy launch an invasion, fight the escort battle and take the possession | `screens/overview/components/MonthReportInvasionSection.tsx` | `apps/desktop/src/renderer/screens/overview/components/MonthReportInvasionSection.test.tsx` |
| presence-revolt-pressure | See unrest after uncovered stations | `shell/status-strip/panels/NationPanel.tsx` | `apps/desktop/src/renderer/shell/StatusStripUnrest.test.tsx` |
| ship-readiness | See and manage ship readiness | `screens/fleet/station/FleetStationSection.tsx` | `apps/desktop/src/renderer/screens/fleet/station/useStationAssignment.test.tsx` |
| combat-fought-battle | Fight a battle: gunnery, spotting, contact, movement, weather, damage, torpedoes under stance, speed and course orders | `screens/battle/PlayerBattleScreen.tsx` | `apps/desktop/src/main/commands/battleOfferCommands.test.ts` |
| read-campaign-overview | Read the campaign overview | `screens/overview/OverviewScreen.tsx` | `apps/desktop/src/main/commands/inspectCampaign.test.ts` |
| read-world-map | Read the world map (Map, Overview, F1, Fleet) | `screens/strategic-map/StrategicMapScreen.tsx` | `apps/desktop/src/renderer/screens/strategic-map/StrategicMapScreen.test.tsx` |
| read-battle-history | Read the battle history | `screens/diplomacy/components/BattleHistorySection.tsx` | `apps/desktop/src/renderer/screens/diplomacy/components/BattleHistorySection.test.tsx` |
| read-priorities | Read strategic priorities | `screens/overview/PrioritiesCard.tsx` | `apps/desktop/src/renderer/screens/overview/PrioritiesCard.test.tsx` |
| read-opening-briefing | Read the opening briefing | `screens/new-game/NewGameBriefingScreen.tsx` | `apps/desktop/src/renderer/screens/new-game/NewGameBriefingScreen.test.tsx` |
| start-new-game | Choose a nation and options and start a new campaign | `screens/new-game/NewGameLaunchingScreen.tsx` | `apps/desktop/src/renderer/screens/new-game/NewGameLaunchingScreen.test.tsx` |
| manage-campaign-files | Save, copy, close, load, verify, replay and recover a campaign | `screens/campaign-file/CampaignFileScreen.tsx` | `apps/desktop/src/renderer/screens/campaign-file/CampaignFileScreen.test.tsx` |
| persist-ui-state | Remember inspector layout, preferences and dismissed messages | `screens/campaign-preferences/CampaignPreferencesScreen.tsx` | `apps/desktop/src/main/uiState.test.ts` |
| national-events | Answer a monthly event dilemma, or let it lapse | `shell/interruptions/DecisionDialog.tsx` | `apps/desktop/src/main/commands/resolveTurnEvents.test.ts` |
| unrest-economy-drag | See unrest slow growth, colony income and the research cap on the Treasury screen | `screens/treasury/TreasuryScreen.tsx` | `apps/desktop/src/renderer/screens/treasury/TreasuryScreen.test.tsx` |
| colony-income-decay | See colony income and its time decay in the monthly economy outlook | `screens/treasury/TreasuryScreen.tsx` | `apps/desktop/src/renderer/screens/treasury/TreasuryScreen.test.tsx` |

## Dormant by decision

| Row | Player verb | Decision |
| --- | --- | --- |
| construction-events | Learn why a build slipped or cost more | #584 |
| event-answer-unrest | See unrest rise or fall after a crisis answer | #427 |
| officer-trait-effects | See an officer trait change battle accuracy | #585 |
| arms-treaty | Be bound by an arms limitation treaty, cheat on it or see it break | #398 |
| invasion-surprise-attack | Open a war with a surprise strike on the enemy fleet at anchor before 1925 | #1004 |
| division-battle-experience | Divisions gain experience from the battles they fight | #276 |
| aircraft-and-carriers | Develop aircraft and operate carriers | RULES.md#dormant-by-decision |
| combat-air-combat | Air combat and air defence in a battle | RULES.md#dormant-by-decision |
| combat-carrier-operations | Carrier operations in a battle | RULES.md#dormant-by-decision |
| combat-mines | Mine laying and sweeping | RULES.md#dormant-by-decision |
| combat-missiles | Surface-to-surface missile salvos | RULES.md#dormant-by-decision |
| combat-navigation | Machinery speed effects: fouling, breakdowns, vibration | RULES.md#dormant-by-decision |
| combat-formation | Formation keeping | RULES.md#dormant-by-decision |
| combat-submarines | Submarine operations | RULES.md#dormant-by-decision |
| combat-division-ai | Division AI orders in battle | RULES.md#dormant-by-decision |
| combat-coastal-defense | Coastal defence batteries | RULES.md#dormant-by-decision |
| combat-smoke | Smokescreens and funnel smoke | RULES.md#dormant-by-decision |
| national-traits | Play a nation whose national traits change shipbuilding, prestige loss, budget and surprise attack | #424 |

## Internal

| Row | Capability | Commands |
| --- | --- | --- |
| budget-project-command | Budget a project (AI command only) | - |
| battle-gun-quality-rules | Per-nation gun quality by caliber band applied to battle reload | - |
| command-lifecycle-definitions | Command definitions for budget, halt, resume and acceleration | - |
| design-studies | Design study bookkeeping | - |
| foreign-contract-monthly | Monthly foreign-contract, insight and war-policy steps | - |
| phase-engine-infrastructure | Errors, ledger, month pipeline and replay verification | - |
| combat-terrain | Coast, shoals and base exclusion zones in battle | - |
| battle-terrain-placement | Area terrain handed to battle resolution by campaign area | - |
| combat-tactical-core | Tactical simulation loop, clock, targeting and battle generation | - |
| combat-battle-resolution | Battle resolution, auto-resolution, endings and ledger | - |
| combat-aircraft-model | Aircraft data model shared by air combat and carriers | - |
| combat-shared-support | Interface contract, error, reason-code and schema helpers | - |
| read-content-catalogues | Read drawing-board, presentation and UI catalogue content | `inspectDrawingBoardContent`, `inspectPresentationContent`, `inspectUiCatalogue` |
| debug-tactical-sandbox | Generate, resolve and replay battles in the debug Tactical Sandbox | `generateBattle`, `resolveBattle`, `resolveTacticalBattle`, `replayBattleBoundary` |
| debug-simulation-screen | Inspect the turn report and time-lapse through the debug Simulation screen | - |
| debug-debugging-screen | Inspect AST and wide-event telemetry through the debug Debugging screen | - |
| debug-generation-report-export | Copy the fleet generation report in the debug screen | `exportGenerationReport` |
| debug-battle-drill-seed | Seed a campaign battle drill for end-to-end tests | `seedCampaignBattleDrill` |

