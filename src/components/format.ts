export const usd = (n: number | null | undefined) =>
  typeof n === "number"
    ? n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })
    : "—";

export const pct = (n: number) => `${Math.round(n * 100)}%`;

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

export const riskColor: Record<string, string> = {
  low: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30",
  medium: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  high: "bg-rose-500/15 text-rose-300 ring-rose-500/30",
  critical: "bg-rose-600/25 text-rose-200 ring-rose-500/50",
};

export const statusColor: Record<string, string> = {
  booked: "bg-sky-500/15 text-sky-300",
  in_transit: "bg-indigo-500/15 text-indigo-300",
  rerouted: "bg-emerald-500/15 text-emerald-300",
  delay_acknowledged: "bg-amber-500/15 text-amber-300",
  delivered: "bg-slate-500/15 text-slate-300",
  pending_approval: "bg-amber-500/15 text-amber-300",
  approved: "bg-emerald-500/15 text-emerald-300",
  rejected: "bg-rose-500/15 text-rose-300",
  expired: "bg-slate-500/15 text-slate-400",
};
