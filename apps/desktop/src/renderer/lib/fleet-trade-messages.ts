export const FLEET_TRADE_MESSAGES = {
  "fleet.fleet_trade_quota.summary": "Trade protection quota {value} ships",
  "fleet.fleet_trade_quota.fleet": "Ships required by fleet size",
  "fleet.fleet_trade_quota.economy": "Ships required by resources",
  "fleet.fleet_trade_assigned.summary": "{value} ships count toward the quota",
  "fleet.fleet_trade_assigned.holding": "Ships on trade protection",
  "fleet.fleet_trade_assigned.excluded": "Ships that hold the duty but do not count",
  "fleet.fleet_trade_shortfall.summary": "Quota unmet by {value} of 10000",
  "fleet.trade.heading": "Trade protection and raiding",
  "fleet.trade.intro":
    "In a war month your merchant fleet needs a quota of active escorts on trade protection. Each missing share raises the chance that enemy raiders sink merchantmen. Raiders attack the trade of the powers you fight.",
  "fleet.trade.peace":
    "No war is under way, so the quota is not in force. It applies in war months.",
  "fleet.trade.war": "A war is under way, so the quota is in force this month.",
  "fleet.trade.quota": "Quota: {quota} ships",
  "fleet.trade.assigned": "On trade protection and counted: {assigned}",
  "fleet.trade.shortfall": "Short by {shortfall} ships ({percent}% of the quota)",
  "fleet.trade.met": "The quota is met.",
  "fleet.trade.pool": "Merchant pool: {percent}% of full strength",
  "fleet.fleet_trade_quota.submarines": "Ships required by enemy submarines",
  "fleet.fleet_trade_sinkings.summary": "{value} merchant ships sunk last month",
  "fleet.trade.submarines":
    "Enemy submarines in the war: {boats}, adding {term} ships to the quota",
  "fleet.trade.sinkings":
    "Last month: {raiders} sunk by raiders, {submarines} by submarines; {sunk} enemy submarines sunk by your patrols, {qships} of your Q-ships lost",
  "fleet.trade.policy.PRIZE_RULES":
    "Your submarine policy: prize rules. Change it on the Diplomacy screen.",
  "fleet.trade.policy.UNRESTRICTED":
    "Your submarine policy: unrestricted. Sinkings rise, enemy unrest rises and neutral nations grow hostile. Change it on the Diplomacy screen.",
  "fleet.trade.policy.FLEET_SUPPORT":
    "Your submarine policy: fleet support. Boats hunt warships, not merchant shipping. Change it on the Diplomacy screen.",
  "fleet.trade.reload": "Reload",
  "fleet.trade.retry": "Retry",
  "fleet.trade.outcomeUnknown": "The outcome of the last request is unknown.",
  "fleet.trade.noShips": "No ships are available.",
  "fleet.trade.shipLabel": "Select {name}",
  "fleet.trade.duty.TRADE_PROTECTION": "trade protection",
  "fleet.trade.duty.RAIDER": "raider",
  "fleet.trade.flag.contributes": "counts toward the quota",
  "fleet.trade.flag.noContribute": "hull does not count toward the quota",
  "fleet.trade.flag.canRaid": "can raid",
  "fleet.trade.flag.cannotRaid": "cannot raid",
  "fleet.trade.assign": "Trade protection",
  "fleet.trade.raider": "Raider",
  "fleet.trade.clear": "Clear duty",
  "fleet.trade.rejected": "Trade duty rejected. Nothing was queued.",
  "fleet.trade.reason.UNDER_CONSTRUCTION": "{name} is still under construction.",
  "fleet.trade.reason.NOT_OPERATIONAL": "{name} is under rebuild.",
  "fleet.trade.reason.NOT_ACTIVE": "{name} is not on active service.",
  "fleet.trade.reason.ALREADY_ASSIGNED": "{name} holds another assignment.",
  "fleet.trade.reason.NOT_OWNED": "{name} is not one of your ships.",
  "fleet.trade.reason.NOT_ASSIGNED": "{name} holds no trade duty.",
  "fleet.trade.reason.EMPTY_BATCH": "No ship was selected.",
  "fleet.trade.reason.DUPLICATE_SHIP": "{name} was selected more than once.",
  "fleet.trade.queued.TRADE_PROTECTION.one":
    "1 ship queued for trade protection. It takes effect when you advance.",
  "fleet.trade.queued.TRADE_PROTECTION.many":
    "{n} ships queued for trade protection. It takes effect when you advance.",
  "fleet.trade.queued.RAIDER.one": "1 ship queued as a raider. It takes effect when you advance.",
  "fleet.trade.queued.RAIDER.many":
    "{n} ships queued as raiders. It takes effect when you advance.",
  "fleet.trade.queued.NONE.one":
    "1 ship queued to leave its duty. It takes effect when you advance.",
  "fleet.trade.queued.NONE.many":
    "{n} ships queued to leave their duty. It takes effect when you advance.",
} as const;
