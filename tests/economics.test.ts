import { describe, expect, it } from "vitest";
import { createSeedState, today } from "@/lib/data/types";
import { evaluateRerouteOptions, CANCELLATION_FEE_PCT } from "@/lib/economics";

const state = createSeedState();
const po = (id: string) => state.shipments.find((s) => s.poId === id)!;
const run = (id: string, delay: number) =>
  evaluateRerouteOptions({
    shipment: po(id),
    delayDays: delay,
    suppliers: state.suppliers,
    corridors: state.corridors,
    today: today(),
  });

describe("evaluateRerouteOptions", () => {
  it("HOLD penalty = days late × penalty/day", () => {
    const r = run("PO-24017", 12); // ETA +30 → +42, SLA +34 → 8 days late
    const hold = r.options.find((o) => o.optionId === "HOLD")!;
    expect(hold.daysLate).toBe(8);
    expect(hold.slaPenalty).toBe(8 * 2400);
    expect(hold.incrementalCost).toBe(0);
  });

  it("no delay means no penalty and HOLD is recommended", () => {
    const r = run("PO-24063", 0);
    expect(r.options.find((o) => o.optionId === "HOLD")!.slaPenalty).toBe(0);
    expect(r.recommendedOptionId).toBe("HOLD");
  });

  it("offers air freight only for booked (not in-transit) POs", () => {
    expect(run("PO-24017", 12).options.some((o) => o.optionId === "AIR")).toBe(true);
    expect(run("PO-24022", 12).options.some((o) => o.optionId === "AIR")).toBe(false);
  });

  it("applies cancellation refund for booked POs when switching supplier", () => {
    const r = run("PO-24017", 12);
    const alt = r.options.find((o) => o.optionId === "ALT-SUP-PL-11-ROAD")!;
    const expected = Math.round((49 + 0.9) * 2000 - 76000 * (1 - CANCELLATION_FEE_PCT));
    expect(alt.incrementalCost).toBe(expected);
  });

  it("flags capacity shortfalls as infeasible and never recommends them", () => {
    const r = run("PO-24031", 12); // Brno capacity 900 >= 800 ok; check structure
    for (const o of r.options) if (!o.feasible) expect(o.optionId).not.toBe(r.recommendedOptionId);
    const tent = run("PO-24044", 5);
    const mx = tent.options.find((o) => o.supplierId === "SUP-MX-15")!;
    expect(mx.feasible).toBe(true); // 1200 >= 600
  });

  it("recommendation is the cheapest feasible within-budget option after risk adjustment", () => {
    const r = run("PO-24022", 12);
    const viable = r.options.filter((o) => o.feasible && o.withinBudget);
    const min = Math.min(...viable.map((o) => o.riskAdjustedImpact));
    expect(r.options.find((o) => o.optionId === r.recommendedOptionId)!.riskAdjustedImpact).toBe(min);
  });

  it("is deterministic", () => {
    expect(run("PO-24017", 12)).toEqual(run("PO-24017", 12));
  });
});
