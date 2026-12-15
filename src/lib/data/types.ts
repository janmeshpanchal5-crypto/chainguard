import {
  ADVISORIES,
  CORRIDORS,
  SHIPMENTS,
  SUPPLIERS,
  type AdvisorySeed,
  type CorridorSeed,
  type SupplierSeed,
} from "./seed";

export type Corridor = CorridorSeed;
export type Advisory = AdvisorySeed;
export type Supplier = SupplierSeed;

export type ShipmentStatus =
  | "booked"
  | "in_transit"
  | "rerouted"
  | "delay_acknowledged"
  | "delivered";

export interface Shipment {
  poId: string;
  sku: string;
  product: string;
  quantity: number;
  unitWeightKg: number;
  supplierId: string;
  corridorId: string | null;
  mode: "ocean" | "air" | "road" | "rail";
  status: ShipmentStatus;
  orderValue: number;
  customer: string;
  customerOrderValue: number;
  eta: string; // ISO date (YYYY-MM-DD)
  slaDue: string; // ISO date
  slaPenaltyPerDay: number;
  maxExpediteBudget: number;
  history: string[];
}

export type ProposalStatus = "pending_approval" | "approved" | "rejected" | "expired";

export interface RerouteProposal {
  id: string;
  poId: string;
  optionId: string;
  optionLabel: string;
  action: "switch_supplier" | "switch_mode" | "hold_and_notify";
  newSupplierId: string | null;
  newMode: Shipment["mode"];
  newEta: string;
  incrementalCost: number;
  slaPenalty: number;
  totalImpact: number;
  savingsVsHold: number;
  overBudget: boolean;
  rationale: string;
  customerNotice: string;
  status: ProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
}

export interface CustomerNotice {
  id: string;
  poId: string;
  customer: string;
  message: string;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  at: string;
  actor: "agent" | "human" | "system";
  action: string;
  detail: string;
}

export interface WorkspaceState {
  version: 1;
  seededAt: string;
  corridors: Corridor[];
  advisories: Advisory[];
  suppliers: Supplier[];
  shipments: Shipment[];
  proposals: RerouteProposal[];
  notices: CustomerNotice[];
  audit: AuditEntry[];
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(base: Date | string, days: number): string {
  const d = typeof base === "string" ? new Date(`${base}T00:00:00Z`) : new Date(base);
  d.setUTCDate(d.getUTCDate() + Math.round(days));
  return isoDate(d);
}

export function daysBetween(fromIso: string, toIso: string): number {
  const a = new Date(`${fromIso}T00:00:00Z`).getTime();
  const b = new Date(`${toIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function today(): string {
  return isoDate(new Date());
}

export function createSeedState(): WorkspaceState {
  const now = new Date();
  const t = isoDate(now);
  return {
    version: 1,
    seededAt: now.toISOString(),
    corridors: structuredClone(CORRIDORS),
    advisories: structuredClone(ADVISORIES),
    suppliers: structuredClone(SUPPLIERS),
    shipments: SHIPMENTS.map((s) => ({
      poId: s.poId,
      sku: s.sku,
      product: s.product,
      quantity: s.quantity,
      unitWeightKg: s.unitWeightKg,
      supplierId: s.supplierId,
      corridorId: s.corridorId,
      mode: s.mode,
      status: s.status,
      orderValue: s.orderValue,
      customer: s.customer,
      customerOrderValue: s.customerOrderValue,
      eta: addDays(t, s.etaOffset),
      slaDue: addDays(t, s.slaDueOffset),
      slaPenaltyPerDay: s.slaPenaltyPerDay,
      maxExpediteBudget: s.maxExpediteBudget,
      history: [`${t}: PO created (${s.status})`],
    })),
    proposals: [],
    notices: [],
    audit: [
      {
        id: "AUD-0",
        at: now.toISOString(),
        actor: "system",
        action: "workspace_seeded",
        detail: "Demo ERP workspace seeded with 6 open purchase orders.",
      },
    ],
  };
}
