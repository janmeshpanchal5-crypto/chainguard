"use client";

import { Database, FileText, History, Package, RotateCcw } from "lucide-react";
import { cn, statusColor, usd } from "./format";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface WorkspaceView {
  workspaceId: string;
  backend: "postgres" | "memory";
  shipments: any[];
  suppliers: { id: string; name: string; country: string }[];
  corridors: { id: string; name: string }[];
  proposals: any[];
  notices: any[];
  audit: any[];
}

export function ErpPanel({
  data,
  loading,
  error,
  onReset,
  onRefresh,
}: {
  data: WorkspaceView | null;
  loading: boolean;
  error: string | null;
  onReset: () => void;
  onRefresh: () => void;
}) {
  const supplierName = (id: string) => data?.suppliers.find((s) => s.id === id)?.name ?? id;
  const pending = data?.proposals.filter((p) => p.status === "pending_approval").length ?? 0;

  return (
    <aside className="flex h-full flex-col gap-3 overflow-y-auto scroll-thin rounded-2xl border border-white/10 bg-slate-950/50 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Database className="h-4 w-4 text-sky-300" /> Live ERP state
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onRefresh} className="text-xs text-slate-400 hover:text-white">
            {loading ? "Refreshing…" : "Refresh"}
          </button>
          <button
            onClick={onReset}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs text-slate-300 hover:bg-white/5"
            title="Restore the original demo purchase orders"
          >
            <RotateCcw className="h-3 w-3" /> Reset demo
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-rose-500/10 p-2 text-xs text-rose-200">
          {error}{" "}
          <button className="underline" onClick={onRefresh}>
            Retry
          </button>
        </div>
      )}

      {!data && !error && <div className="text-xs text-slate-500">Loading workspace…</div>}

      {data && (
        <>
          <div className="flex flex-wrap gap-2 text-[11px] text-slate-400">
            <span>workspace <span className="font-mono text-slate-300">{data.workspaceId.slice(0, 10)}</span></span>
            <span>· store <span className="text-slate-300">{data.backend}</span></span>
            {pending > 0 && <span className="text-amber-300">· {pending} awaiting approval</span>}
          </div>

          <section>
            <h3 className="mb-1.5 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400">
              <Package className="h-3 w-3" /> Purchase orders
            </h3>
            <div className="space-y-1.5">
              {data.shipments.map((s) => (
                <div key={s.poId} className="rounded-lg bg-slate-900/70 p-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-slate-100">{s.poId}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px]", statusColor[s.status])}>
                      {s.status.replace("_", " ")}
                    </span>
                  </div>
                  <div className="mt-0.5 text-slate-300">
                    {s.product} × {s.quantity}
                  </div>
                  <div className="mt-0.5 flex flex-wrap justify-between gap-x-2 text-[11px] text-slate-500">
                    <span>
                      {supplierName(s.supplierId)} · {s.mode}
                    </span>
                    <span>
                      ETA {s.eta} · SLA {s.slaDue}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h3 className="mb-1.5 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400">
              <FileText className="h-3 w-3" /> Customer notices
            </h3>
            {data.notices.length === 0 ? (
              <div className="text-xs text-slate-500">None sent yet — notices are logged only after approval.</div>
            ) : (
              <div className="space-y-1.5">
                {data.notices.map((n) => (
                  <div key={n.id} className="rounded-lg bg-slate-900/70 p-2 text-xs">
                    <div className="text-slate-200">
                      To {n.customer} re {n.poId}
                    </div>
                    <div className="mt-0.5 line-clamp-3 italic text-slate-400">{n.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-1.5 flex items-center gap-1 text-[11px] uppercase tracking-wide text-slate-400">
              <History className="h-3 w-3" /> Audit log
            </h3>
            <ol className="space-y-1 text-[11px]">
              {data.audit.map((a) => (
                <li key={a.id} className="flex gap-2">
                  <span
                    className={cn(
                      "w-12 shrink-0 font-semibold",
                      a.actor === "human" ? "text-emerald-300" : a.actor === "agent" ? "text-indigo-300" : "text-slate-500",
                    )}
                  >
                    {a.actor}
                  </span>
                  <span className="text-slate-400">
                    <span className="text-slate-300">{a.action}</span> — {a.detail}
                  </span>
                </li>
              ))}
            </ol>
          </section>

          <div className="mt-auto text-[10px] text-slate-600">
            Total open order value: {usd(data.shipments.reduce((a, s) => a + (s.orderValue ?? 0), 0))}
          </div>
        </>
      )}
    </aside>
  );
}
