import { addDays, daysBetween, type Shipment, type Supplier, type Corridor } from "./data/types";

/**
 * Deterministic reroute economics.
 *
 * The LLM never does arithmetic on money. It decides *which* POs to analyse and which
 * options to propose; this module computes costs, ETAs and SLA penalties so the numbers
 * shown to a manager are reproducible and unit-tested.
 */

export type OptionAction = "hold_and_notify" | "switch_mode" | "switch_supplier";

export interface RerouteOption {
  optionId: string;
  action: OptionAction;
  label: string;
  supplierId: string;
  supplierName: string;
  mode: Shipment["mode"];
  newEta: string;
  daysLate: number; // vs customer SLA (0 if on time)
  slaPenalty: number;
  incrementalCost: number; // extra spend vs. the original plan
  totalImpact: number; // incrementalCost + slaPenalty
  riskAdjustedImpact: number; // totalImpact + reliability risk premium
  reliability: number;
  feasible: boolean;
  withinBudget: boolean;
  notes: string[];
}

export interface EconomicsResult {
  poId: string;
  assumedDelayDays: number;
  originalEta: string;
  disruptedEta: string;
  slaDue: string;
  maxExpediteBudget: number;
  options: RerouteOption[];
  recommendedOptionId: string | null;
  recommendationReason: string;
}

/** Cancellation fee charged by the original supplier when a *booked* PO is cancelled. */
export const CANCELLATION_FEE_PCT = 0.15;
/** Holding cost when an in-transit shipment lands late and becomes surplus stock. */
export const SURPLUS_CARRYING_PCT = 0.08;
/** Risk premium: expected penalty from a supplier missing its own lead time. */
export const RELIABILITY_SLIP_DAYS = 10;

const round = (n: number) => Math.round(n);

function penaltyFor(eta: string, slaDue: string, perDay: number) {
  const daysLate = Math.max(0, daysBetween(slaDue, eta));
  return { daysLate, penalty: daysLate * perDay };
}

export function evaluateRerouteOptions(params: {
  shipment: Shipment;
  delayDays: number;
  suppliers: Supplier[];
  corridors: Corridor[];
  today: string;
}): EconomicsResult {
  const { shipment: po, delayDays, suppliers, corridors, today } = params;
  const delay = Math.max(0, Math.round(delayDays));
  const disruptedEta = addDays(po.eta, delay);
  const unitCostOriginal = po.orderValue / po.quantity;
  const options: RerouteOption[] = [];

  const primary = suppliers.find((s) => s.id === po.supplierId);
  const corridor = corridors.find((c) => c.id === po.corridorId);

  const reliabilityPremium = (reliability: number) =>
    round((1 - reliability) * RELIABILITY_SLIP_DAYS * po.slaPenaltyPerDay);

  // 1) Hold: accept the disruption, notify the customer.
  {
    const { daysLate, penalty } = penaltyFor(disruptedEta, po.slaDue, po.slaPenaltyPerDay);
    const reliability = primary?.reliability ?? 0.85;
    options.push({
      optionId: "HOLD",
      action: "hold_and_notify",
      label: "Hold course & notify customer",
      supplierId: po.supplierId,
      supplierName: primary?.name ?? po.supplierId,
      mode: po.mode,
      newEta: disruptedEta,
      daysLate,
      slaPenalty: penalty,
      incrementalCost: 0,
      totalImpact: penalty,
      riskAdjustedImpact: penalty + reliabilityPremium(reliability),
      reliability,
      feasible: true,
      withinBudget: true,
      notes: [
        delay > 0
          ? `Shipment absorbs the ${delay}-day disruption.`
          : "No disruption delay assumed.",
      ],
    });
  }

  // 2) Switch mode with the same supplier (air freight) — only if not yet shipped.
  if (primary && po.status === "booked") {
    const air = primary.freight.find((f) => f.mode === "air");
    const ocean = primary.freight.find((f) => f.mode === "ocean");
    if (air) {
      const catalogItem = primary.catalog.find((c) => c.sku === po.sku);
      const readyDate = addDays(today, catalogItem ? Math.min(catalogItem.leadTimeDays, 5) : 5);
      const newEta = addDays(readyDate, air.transitDays + 2); // +2 days customs & last mile
      const { daysLate, penalty } = penaltyFor(newEta, po.slaDue, po.slaPenaltyPerDay);
      const incremental = round((air.costPerUnit - (ocean?.costPerUnit ?? 0)) * po.quantity);
      const total = incremental + penalty;
      options.push({
        optionId: "AIR",
        action: "switch_mode",
        label: `Convert to air freight (${primary.name})`,
        supplierId: primary.id,
        supplierName: primary.name,
        mode: "air",
        newEta,
        daysLate,
        slaPenalty: penalty,
        incrementalCost: incremental,
        totalImpact: total,
        riskAdjustedImpact: total + reliabilityPremium(primary.reliability),
        reliability: primary.reliability,
        feasible: true,
        withinBudget: incremental <= po.maxExpediteBudget,
        notes: [
          `Air premium of $${(air.costPerUnit - (ocean?.costPerUnit ?? 0)).toFixed(2)}/unit over ocean.`,
          corridor ? `Bypasses the ${corridor.name} lane.` : "",
        ].filter(Boolean),
      });
    }
  }

  // 3) Alternate suppliers carrying the same SKU.
  for (const s of suppliers) {
    if (s.id === po.supplierId) continue;
    const item = s.catalog.find((c) => c.sku === po.sku);
    if (!item) continue;
    const onSameDisruptedLane = s.corridorId !== null && s.corridorId === po.corridorId;

    for (const freight of s.freight) {
      // Ocean on the same disrupted lane inherits the same delay.
      const laneDelay = onSameDisruptedLane && freight.mode === "ocean" ? delay : 0;
      const newEta = addDays(today, item.leadTimeDays + freight.transitDays + laneDelay + 1);
      const { daysLate, penalty } = penaltyFor(newEta, po.slaDue, po.slaPenaltyPerDay);

      const replacementCost = (item.unitCost + freight.costPerUnit) * po.quantity;
      // What we no longer spend / what we lose on the original order:
      const originalOffset =
        po.status === "booked"
          ? // cancel original: refund minus cancellation fee
            -po.orderValue * (1 - CANCELLATION_FEE_PCT)
          : // already shipped: original goods arrive late as surplus stock
            po.orderValue * SURPLUS_CARRYING_PCT;
      const incremental = round(replacementCost + originalOffset);
      const total = incremental + penalty;
      const feasible = item.capacityUnits >= po.quantity;

      const notes = [
        `Unit cost $${item.unitCost} vs original $${unitCostOriginal.toFixed(2)}.`,
        po.status === "booked"
          ? `Original PO cancelled with ${CANCELLATION_FEE_PCT * 100}% fee.`
          : `Original in-transit goods become surplus (${SURPLUS_CARRYING_PCT * 100}% carrying cost).`,
      ];
      if (!feasible) notes.push(`Capacity ${item.capacityUnits} < ${po.quantity} units required.`);
      if (laneDelay > 0) notes.push(`Ships on the same disrupted lane (+${laneDelay} days).`);

      options.push({
        optionId: `ALT-${s.id}-${freight.mode.toUpperCase()}`,
        action: "switch_supplier",
        label: `Source from ${s.name} (${s.country}) via ${freight.mode}`,
        supplierId: s.id,
        supplierName: s.name,
        mode: freight.mode,
        newEta,
        daysLate,
        slaPenalty: penalty,
        incrementalCost: incremental,
        totalImpact: total,
        riskAdjustedImpact: total + reliabilityPremium(s.reliability),
        reliability: s.reliability,
        feasible,
        withinBudget: incremental <= po.maxExpediteBudget,
        notes,
      });
    }
  }

  options.sort((a, b) => a.riskAdjustedImpact - b.riskAdjustedImpact);

  const viable = options.filter((o) => o.feasible && o.withinBudget);
  const best = viable[0] ?? null;
  const hold = options.find((o) => o.optionId === "HOLD")!;
  let reason: string;
  if (!best) {
    reason = "No feasible option within the expedite budget; escalate to leadership.";
  } else if (best.optionId === "HOLD") {
    reason = "Holding course is cheapest after risk adjustment; notify the customer of the delay.";
  } else {
    reason = `${best.label} saves $${(hold.riskAdjustedImpact - best.riskAdjustedImpact).toLocaleString("en-US")} (risk-adjusted) versus holding course.`;
  }

  return {
    poId: po.poId,
    assumedDelayDays: delay,
    originalEta: po.eta,
    disruptedEta,
    slaDue: po.slaDue,
    maxExpediteBudget: po.maxExpediteBudget,
    options,
    recommendedOptionId: best?.optionId ?? null,
    recommendationReason: reason,
  };
}
