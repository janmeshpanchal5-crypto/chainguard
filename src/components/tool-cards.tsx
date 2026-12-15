"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CloudLightning,
  Loader2,
  Newspaper,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn, pct, riskColor, statusColor, usd } from "./format";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;

function Badge({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ring-white/10", className)}>
      {children}
    </span>
  );
}

/* ---------------- check_corridor_disruptions ---------------- */
export function DisruptionCard({ data }: { data: Any }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold text-white">{data.corridorName}</div>
          <div className="text-xs text-slate-400">{data.corridorId}</div>
        </div>
        <div className="flex items-center gap-2">
          <Badge className={riskColor[data.riskLevel]}>{String(data.riskLevel).toUpperCase()} RISK</Badge>
          <Badge className="bg-slate-800 text-slate-200">+{data.estimatedDelayDays} days est.</Badge>
        </div>
      </div>

      {data.advisories?.length > 0 && (
        <div className="mt-3 space-y-2">
          {data.advisories.map((a: Any) => (
            <div key={a.id} className="flex gap-2 rounded-lg bg-rose-500/5 p-2 text-xs">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
              <div>
                <span className="font-medium text-rose-200">{a.title}</span>{" "}
                <span className="text-slate-400">(+{a.estimatedDelayDays}d · {a.source})</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400">
            <CloudLightning className="h-3 w-3" /> Live weather · 7-day max
          </div>
          {data.liveWeather?.unavailable ? (
            <div className="text-xs text-amber-300">Weather feed unavailable ({data.liveWeather.error})</div>
          ) : (
            <ul className="space-y-1 text-xs">
              {data.liveWeather?.checkpoints?.map((c: Any) => (
                <li key={c.checkpoint} className="flex items-center justify-between gap-2">
                  <span className="text-slate-300">{c.checkpoint}</span>
                  <span className="flex items-center gap-2 text-slate-400">
                    {c.maxGustKmh ?? "?"} km/h gusts
                    <Badge className={riskColor[c.risk]}>{c.risk}</Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400">
            <Newspaper className="h-3 w-3" /> Live news (untrusted)
          </div>
          {data.liveNews?.unavailable ? (
            <div className="text-xs text-amber-300">News feed unavailable — relying on advisories.</div>
          ) : data.liveNews?.untrustedHeadlines?.length ? (
            <ul className="space-y-1 text-xs">
              {data.liveNews.untrustedHeadlines.slice(0, 4).map((h: Any, i: number) => (
                <li key={i} className="truncate text-slate-300" title={h.title}>
                  {h.url ? (
                    <a href={h.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
                      {h.title}
                    </a>
                  ) : (
                    h.title
                  )}{" "}
                  <span className="text-slate-500">· {h.domain}</span>
                </li>
              ))}
            </ul>
          ) : (
            <div className="text-xs text-slate-500">No recent headlines.</div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------------- find_at_risk_shipments ---------------- */
export function AtRiskTable({ data }: { data: Any }) {
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-white">
          {data.atRiskCount} of {data.totalOpenPOs} open POs at risk on {data.corridorId}
        </span>
        <span className="text-xs text-slate-400">
          Exposure if nothing is done: <span className="font-semibold text-rose-300">{usd(data.totalProjectedPenalty)}</span>
        </span>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400">
            <tr>
              <th className="py-1 pr-3 font-medium">PO</th>
              <th className="py-1 pr-3 font-medium">Product</th>
              <th className="py-1 pr-3 font-medium">Customer</th>
              <th className="py-1 pr-3 font-medium">Status</th>
              <th className="py-1 pr-3 font-medium">SLA due</th>
              <th className="py-1 pr-3 text-right font-medium">Days late</th>
              <th className="py-1 text-right font-medium">Penalty</th>
            </tr>
          </thead>
          <tbody>
            {data.shipments?.map((s: Any) => (
              <tr key={s.poId} className="border-t border-white/5">
                <td className="py-1.5 pr-3 font-mono text-slate-200">{s.poId}</td>
                <td className="py-1.5 pr-3 text-slate-300">{s.product}</td>
                <td className="py-1.5 pr-3 text-slate-300">{s.customer}</td>
                <td className="py-1.5 pr-3">
                  <Badge className={statusColor[s.status]}>{s.status.replace("_", " ")}</Badge>
                </td>
                <td className="py-1.5 pr-3 text-slate-400">{s.slaDue}</td>
                <td className={cn("py-1.5 pr-3 text-right", s.atRisk ? "text-rose-300" : "text-emerald-300")}>
                  {s.projectedDaysLate}
                </td>
                <td className="py-1.5 text-right text-slate-200">{usd(s.projectedSlaPenalty)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------------- evaluate_reroute_options ---------------- */
export function OptionsMatrix({ data }: { data: Any }) {
  const options: Any[] = data.options ?? [];
  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/60 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-white">
          {data.poId} · {data.product} <span className="font-normal text-slate-400">for {data.customer}</span>
        </div>
        <div className="text-xs text-slate-400">
          SLA {data.slaDue} · disrupted ETA {data.disruptedEta} · budget {usd(data.maxExpediteBudget)}
        </div>
      </div>
      <div className="overflow-x-auto scroll-thin">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-400">
            <tr>
              <th className="py-1 pr-3 font-medium">Option</th>
              <th className="py-1 pr-3 font-medium">ETA</th>
              <th className="py-1 pr-3 text-right font-medium">Late</th>
              <th className="py-1 pr-3 text-right font-medium">Extra cost</th>
              <th className="py-1 pr-3 text-right font-medium">SLA penalty</th>
              <th className="py-1 pr-3 text-right font-medium">Total impact</th>
              <th className="py-1 pr-3 text-right font-medium">Reliability</th>
              <th className="py-1 font-medium">Checks</th>
            </tr>
          </thead>
          <tbody>
            {options.map((o) => {
              const rec = o.optionId === data.recommendedOptionId;
              return (
                <tr key={o.optionId} className={cn("border-t border-white/5", rec && "bg-emerald-500/10")}>
                  <td className="py-1.5 pr-3 text-slate-200">
                    {rec && <span className="mr-1 text-emerald-300">★</span>}
                    {o.label}
                    <div className="font-mono text-[10px] text-slate-500">{o.optionId}</div>
                  </td>
                  <td className="py-1.5 pr-3 text-slate-300">{o.newEta}</td>
                  <td className={cn("py-1.5 pr-3 text-right", o.daysLate ? "text-rose-300" : "text-emerald-300")}>
                    {o.daysLate}d
                  </td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{usd(o.incrementalCost)}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{usd(o.slaPenalty)}</td>
                  <td className="py-1.5 pr-3 text-right font-semibold text-white">{usd(o.totalImpact)}</td>
                  <td className="py-1.5 pr-3 text-right text-slate-300">{pct(o.reliability)}</td>
                  <td className="py-1.5">
                    <div className="flex flex-wrap gap-1">
                      {!o.feasible && <Badge className="bg-rose-500/15 text-rose-300">no capacity</Badge>}
                      {!o.withinBudget && <Badge className="bg-amber-500/15 text-amber-300">over budget</Badge>}
                      {o.feasible && o.withinBudget && <Badge className="bg-emerald-500/15 text-emerald-300">ok</Badge>}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-slate-300">{data.recommendationReason}</p>
    </div>
  );
}

/* ---------------- propose_reroute (HUMAN-IN-THE-LOOP) ---------------- */
export function ApprovalCard({
  data,
  liveStatus,
  workspaceId,
  onDecided,
}: {
  data: Any;
  liveStatus?: string;
  workspaceId: string;
  onDecided: () => void;
}) {
  const p = data.proposal;
  const po = data.po;
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<null | "approve" | "reject">(null);
  const [error, setError] = useState<string | null>(null);
  const status = liveStatus ?? p.status;

  async function decide(decision: "approve" | "reject") {
    setBusy(decision);
    setError(null);
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ workspaceId, proposalId: p.id, decision, note: note || undefined }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
      onDecided();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        status === "pending_approval" ? "border-amber-400/40 bg-amber-500/5" : "border-white/10 bg-slate-900/60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <ShieldCheck className="h-4 w-4 text-amber-300" />
          Reroute proposal {p.id}
        </div>
        <Badge className={statusColor[status]}>{status.replace("_", " ")}</Badge>
      </div>

      <div className="mt-2 text-sm text-slate-200">
        <span className="font-mono">{po.poId}</span> · {po.product} × {po.quantity} for {po.customer}
      </div>
      <div className="mt-1 text-sm text-emerald-200">{p.optionLabel}</div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-xs md:grid-cols-4">
        <Stat label="ETA" value={`${po.currentEta} → ${p.newEta}`} />
        <Stat label="Extra cost" value={usd(p.incrementalCost)} warn={p.overBudget} />
        <Stat label="Remaining SLA penalty" value={usd(p.slaPenalty)} />
        <Stat label="Saves vs. hold" value={usd(p.savingsVsHold)} good={p.savingsVsHold > 0} />
      </div>
      {p.overBudget && (
        <div className="mt-2 rounded-md bg-amber-500/10 px-2 py-1 text-xs text-amber-200">
          ⚠ Exceeds this PO&apos;s expedite budget of {usd(po.maxExpediteBudget)}. Approval implies budget override.
        </div>
      )}

      <div className="mt-3 text-xs">
        <div className="text-slate-400">Agent rationale</div>
        <p className="mt-0.5 text-slate-200">{p.rationale}</p>
      </div>
      <div className="mt-2 text-xs">
        <div className="text-slate-400">Customer notice (sent on approval)</div>
        <p className="mt-0.5 rounded-md bg-slate-950/60 p-2 italic text-slate-300">{p.customerNotice}</p>
      </div>

      {status === "pending_approval" ? (
        <div className="mt-3 space-y-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={400}
            placeholder="Optional note for the audit log"
            className="w-full rounded-md border border-white/10 bg-slate-950/60 px-2 py-1.5 text-xs text-slate-200 outline-none focus:border-indigo-400"
          />
          <div className="flex gap-2">
            <button
              onClick={() => decide("approve")}
              disabled={busy !== null}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              {busy === "approve" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
              Approve &amp; execute
            </button>
            <button
              onClick={() => decide("reject")}
              disabled={busy !== null}
              className="inline-flex items-center gap-1 rounded-md bg-slate-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-600 disabled:opacity-50"
            >
              {busy === "reject" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <XCircle className="h-3.5 w-3.5" />}
              Reject
            </button>
          </div>
          {error && (
            <div className="flex items-center justify-between rounded-md bg-rose-500/10 px-2 py-1 text-xs text-rose-200">
              {error}
              <button onClick={() => setError(null)} className="underline">dismiss</button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-3 text-xs text-slate-400">
          {status === "approved" && "✅ Executed: purchase order updated and customer notice logged."}
          {status === "rejected" && "Rejected by the operations manager. No changes made."}
          {status === "expired" && "Superseded by a newer proposal or the PO changed."}
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, warn, good }: { label: string; value: string; warn?: boolean; good?: boolean }) {
  return (
    <div className="rounded-md bg-slate-950/50 p-2">
      <div className="text-[10px] uppercase tracking-wide text-slate-500">{label}</div>
      <div className={cn("mt-0.5 font-semibold", warn ? "text-amber-300" : good ? "text-emerald-300" : "text-slate-100")}>
        {value}
      </div>
    </div>
  );
}

/* ---------------- submit_assessment ---------------- */
export function AssessmentCard({ data }: { data: Any }) {
  const a = data.assessment ?? data;
  return (
    <div className="rounded-xl border border-indigo-400/30 bg-indigo-500/5 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-white">{a.headline}</div>
        <Badge className={riskColor[a.overallRisk]}>OVERALL {String(a.overallRisk).toUpperCase()}</Badge>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <Stat label="Exposure if no action" value={usd(a.totalExposureUsd)} warn />
        <Stat label="Projected savings" value={usd(a.projectedSavingsUsd)} good={a.projectedSavingsUsd > 0} />
      </div>
      {a.atRiskPurchaseOrders?.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs">
          {a.atRiskPurchaseOrders.map((p: Any) => (
            <li key={p.poId} className="flex flex-wrap items-center gap-2 text-slate-300">
              <span className="font-mono text-slate-100">{p.poId}</span> {p.customer} · penalty {usd(p.projectedSlaPenaltyUsd)}
              {p.proposalId && <Badge className="bg-amber-500/15 text-amber-300">{p.proposalId} awaiting approval</Badge>}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 text-xs">
        <div className="text-slate-400">Next steps</div>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-200">
          {a.nextSteps?.map((s: string, i: number) => <li key={i}>{s}</li>)}
        </ul>
      </div>
      {a.caveats?.length > 0 && (
        <div className="mt-2 text-xs text-slate-400">Caveats: {a.caveats.join(" · ")}</div>
      )}
    </div>
  );
}
